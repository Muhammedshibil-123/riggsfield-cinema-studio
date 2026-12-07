// Secrets: .dev.vars locally, `wrangler secret put` in production.
interface __BaseEnv_Env {
  SUPABASE_SERVICE_ROLE_KEY: string
  KEYS_ENCRYPTION_SECRET: string
}
