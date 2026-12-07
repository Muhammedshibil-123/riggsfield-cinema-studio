import { createClient, type SupabaseClient } from "@supabase/supabase-js"

import { HttpError } from "./errors"

let cached: { url: string; key: string; client: SupabaseClient } | null = null

/** Service-role client. It bypasses row level security, so every query made
    with it must filter by the signed-in user's id. */
export function adminDb(env: Env): SupabaseClient {
  const url = env.SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || url.includes("YOUR-PROJECT") || !key)
    throw new HttpError(500, "Supabase is not configured on the server.")
  if (cached?.url === url && cached.key === key) return cached.client
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  cached = { url, key, client }
  return client
}

/** Throws a user-safe error when Supabase reports one. Writes without
    `.select()` return no data; they come back as an empty list. */
export function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) {
    console.error("[db]", result.error.message)
    throw new HttpError(500, "Database request failed. Try again.")
  }
  return (result.data ?? []) as NonNullable<T>
}
