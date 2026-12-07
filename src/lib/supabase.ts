import { createClient, type SupabaseClient } from "@supabase/supabase-js"

import type { PublicConfig } from "@shared/api"

let client: SupabaseClient | null = null

/** Reads the public Supabase settings from the Worker and creates the client once. */
export async function initSupabase(): Promise<SupabaseClient> {
  if (client) return client
  const res = await fetch("/api/config")
  if (!res.ok) throw new Error(`The server is not reachable (${res.status}).`)
  const config = (await res.json()) as PublicConfig
  if (!config.supabaseUrl || config.supabaseUrl.includes("YOUR-PROJECT") || !config.supabaseAnonKey)
    throw new Error("Supabase is not set up yet. Follow docs/SETUP.md, step 2.")
  client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })
  return client
}

/** The client; only valid after initSupabase() resolved (main.tsx waits for it). */
export function supabase(): SupabaseClient {
  if (!client) throw new Error("Supabase is not ready yet.")
  return client
}

/** The signed-in user's id, or throws. */
export async function currentUserId(): Promise<string> {
  const { data } = await supabase().auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new Error("You are signed out. Sign in again.")
  return id
}
