import { PROVIDERS, type KeyHints, type KeyStatus, type Provider } from "@shared/api"

import { decryptText, encryptText } from "../lib/crypto"
import { adminDb, must } from "../lib/db"
import { HttpError } from "../lib/errors"
import { cleanApiKey } from "../providers/types"

const context = (userId: string, provider: Provider) => `${userId}:${provider}`

export async function saveKey(
  env: Env,
  userId: string,
  provider: Provider,
  apiKey: string
): Promise<void> {
  const key = cleanApiKey(apiKey)
  if (key.length > 500) throw new HttpError(400, "That API key is too long.")
  const sealed = await encryptText(env.KEYS_ENCRYPTION_SECRET, key, context(userId, provider))
  must(
    await adminDb(env).from("api_keys").upsert({
      user_id: userId,
      provider,
      ciphertext: sealed.ciphertext,
      iv: sealed.iv,
      hint: key.slice(-4),
      updated_at: new Date().toISOString(),
    })
  )
}

export async function deleteKey(env: Env, userId: string, provider: Provider): Promise<void> {
  must(
    await adminDb(env)
      .from("api_keys")
      .delete()
      .eq("user_id", userId)
      .eq("provider", provider)
  )
}

/** The decrypted key, or null when the user has not saved one. */
export async function readKey(
  env: Env,
  userId: string,
  provider: Provider
): Promise<string | null> {
  const rows = must(
    await adminDb(env)
      .from("api_keys")
      .select("ciphertext, iv")
      .eq("user_id", userId)
      .eq("provider", provider)
      .limit(1)
  )
  const row = rows[0]
  if (!row) return null
  try {
    return await decryptText(env.KEYS_ENCRYPTION_SECRET, row.ciphertext, row.iv, context(userId, provider))
  } catch {
    throw new HttpError(
      500,
      `Your saved ${providerLabel(provider)} key could not be read. Save it again in Settings.`
    )
  }
}

export async function requireKey(env: Env, userId: string, provider: Provider): Promise<string> {
  const key = await readKey(env, userId, provider)
  if (!key) throw new HttpError(400, `Connect your ${providerLabel(provider)} API key first.`)
  return key
}

export async function keyStatus(
  env: Env,
  userId: string
): Promise<{ status: KeyStatus; hints: KeyHints }> {
  const rows = must(
    await adminDb(env).from("api_keys").select("provider, hint").eq("user_id", userId)
  ) as { provider: Provider; hint: string }[]
  const status = Object.fromEntries(PROVIDERS.map((p) => [p, false])) as KeyStatus
  const hints: KeyHints = {}
  for (const row of rows) {
    status[row.provider] = true
    hints[row.provider] = row.hint
  }
  return { status, hints }
}

export function providerLabel(provider: Provider): string {
  return provider === "higgsfield" ? "Higgsfield" : provider === "vivix" ? "Vivix" : "Google"
}
