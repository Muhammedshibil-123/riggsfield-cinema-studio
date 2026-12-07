import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose"

import { sha256Hex } from "./crypto"
import { adminDb, must } from "./db"

const jwksByUrl = new Map<string, JWTVerifyGetKey>()

/** The user id inside a Supabase access token, or null when it is not valid. */
export async function userFromAccessToken(
  env: Env,
  token: string
): Promise<string | null> {
  try {
    const { alg } = decodeProtectedHeader(token)
    if (alg && alg !== "HS256") {
      const issuer = `${env.SUPABASE_URL}/auth/v1`
      let jwks = jwksByUrl.get(issuer)
      if (!jwks) {
        jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))
        jwksByUrl.set(issuer, jwks)
      }
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: "authenticated",
      })
      return typeof payload.sub === "string" ? payload.sub : null
    }
  } catch {
    return null
  }
  // Projects still on the legacy shared secret: let Supabase check the token.
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY },
  })
  if (!response.ok) return null
  const user = (await response.json()) as { id?: unknown }
  return typeof user.id === "string" ? user.id : null
}

export const MCP_TOKEN_PREFIX = "stc_"

/** The owner of a personal MCP token, or null. */
export async function userFromMcpToken(
  env: Env,
  token: string
): Promise<string | null> {
  if (!token.startsWith(MCP_TOKEN_PREFIX) || token.length > 200) return null
  const db = adminDb(env)
  const rows = must(
    await db
      .from("mcp_tokens")
      .select("id, user_id, last_used_at")
      .eq("token_hash", await sha256Hex(token))
      .limit(1)
  )
  const row = rows[0]
  if (!row) return null
  const lastUsed = row.last_used_at ? Date.parse(row.last_used_at) : 0
  if (Date.now() - lastUsed > 60 * 60_000)
    await db
      .from("mcp_tokens")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", row.id)
  return row.user_id as string
}

export function bearerToken(header: string | undefined | null): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(header ?? "")
  return match?.[1]?.trim() || null
}
