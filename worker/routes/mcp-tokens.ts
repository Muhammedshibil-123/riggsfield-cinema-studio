import { createRouter, jsonBody, requireUser } from "../lib/app"
import { MCP_TOKEN_PREFIX } from "../lib/auth"
import { randomToken, sha256Hex } from "../lib/crypto"
import { adminDb, must } from "../lib/db"
import { HttpError } from "../lib/errors"

const MAX_TOKENS = 10

/** Personal connector links. Listing and revoking go straight to Supabase. */
export const mcpTokenRoutes = createRouter()
  .use(requireUser)
  .post("/", async (c) => {
    const { name } = await jsonBody(c.req.raw)
    const label = typeof name === "string" && name.trim() ? name.trim().slice(0, 100) : "Claude"
    const db = adminDb(c.env)
    const existing = must(
      await db.from("mcp_tokens").select("id").eq("user_id", c.var.userId)
    )
    if (existing.length >= MAX_TOKENS)
      throw new HttpError(400, `You can have ${MAX_TOKENS} connector links. Revoke one first.`)
    const token = randomToken(MCP_TOKEN_PREFIX)
    const rows = must(
      await db
        .from("mcp_tokens")
        .insert({ user_id: c.var.userId, name: label, token_hash: await sha256Hex(token) })
        .select("id")
    )
    c.header("Cache-Control", "no-store")
    const origin = new URL(c.req.url).origin
    return c.json({ id: rows[0]!.id, token, url: `${origin}/mcp` })
  })
