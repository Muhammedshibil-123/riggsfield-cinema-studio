/** Shapes shared by the browser app and the Worker API. */
import type { GenerationPlane, Surface } from "./catalog/types"

export const PROVIDERS = ["higgsfield", "vivix", "google"] as const
export type Provider = (typeof PROVIDERS)[number]

export function isProvider(value: unknown): value is Provider {
  return typeof value === "string" && (PROVIDERS as readonly string[]).includes(value)
}

export type KeyStatus = Record<Provider, boolean>
export type KeyHints = Partial<Record<Provider, string>>

export type GenerationStatusValue = "running" | "completed" | "failed"

/** A `generations` table row as Supabase returns it. */
export type GenerationRow = {
  id: string
  user_id: string
  request_id: string
  provider: Provider
  surface: Surface
  model_id: string
  model_label: string
  prompt: string
  settings: Record<string, unknown>
  project_id: string | null
  aspect: number
  status: GenerationStatusValue
  urls: string[]
  error: string | null
  source: "web" | "mcp"
  created_at: string
  trashed_at: string | null
}

export type ProjectRow = {
  id: string
  user_id: string
  name: string
  parent_id: string | null
  color: string | null
  description: string | null
  created_at: string
  updated_at: string
}

export type UserSettingsRow = {
  user_id: string
  preferences: Record<string, unknown>
  model_settings: Record<string, Record<string, unknown>>
  active: Record<string, unknown>
  favorites: string[]
  updated_at: string
}

export type SubmitRequest = { plane: GenerationPlane; projectId?: string }
export type SubmitResponse = { generation: GenerationRow }
export type RefreshRequest = { ids: string[] }
export type RefreshResponse = { generations: GenerationRow[] }

/** Answer to a Higgsfield upload ticket request: the browser PUTs the file itself. */
export type HiggsfieldUploadTicket = {
  upload_url: string
  public_url: string
  content_type: string
  upload_headers: Record<string, string>
}

export type PublicConfig = { supabaseUrl: string; supabaseAnonKey: string }

export type McpTokenCreated = { id: string; token: string; url: string }

/** Files that live only in one browser (uploads, Google results): `/local-media/<id>`.
    The site's service worker (public/local-media-sw.js) serves them from IndexedDB. */
export const LOCAL_URL_PREFIX = "/local-media/"
