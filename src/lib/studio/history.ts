import type { GenerationRow, Provider } from "@shared/api"
import type { Surface } from "@shared/catalog/types"

export type RunStatus = "running" | "completed" | "failed"

/** One generation request and everything the studio shows about it.
    Saved in Supabase's `generations` table (text only: links, not files). */
export interface RunRecord {
  id: string
  /** Provider request id. */
  requestId: string
  provider: Provider
  surface: Surface
  modelId: string
  modelLabel: string
  prompt: string
  settings: Record<string, unknown>
  /** Owning folder, when filed into one. */
  projectId?: string
  /** Aspect ratio as width / height, used by the justified feed before media loads. */
  aspect: number
  status: RunStatus
  /** Result URLs: one video or N images. */
  urls: string[]
  error?: string
  createdAt: number
  /** Set when moved to Trash; restore clears it. */
  trashedAt?: number
  /** Made from Claude through the MCP connector. */
  fromClaude?: boolean
}

export function rowToRecord(row: GenerationRow): RunRecord {
  return {
    id: row.id,
    requestId: row.request_id,
    provider: row.provider,
    surface: row.surface,
    modelId: row.model_id,
    modelLabel: row.model_label,
    prompt: row.prompt,
    settings: row.settings ?? {},
    ...(row.project_id ? { projectId: row.project_id } : {}),
    aspect: row.aspect || 1,
    status: row.status,
    urls: row.urls ?? [],
    ...(row.error ? { error: row.error } : {}),
    createdAt: Date.parse(row.created_at),
    ...(row.trashed_at ? { trashedAt: Date.parse(row.trashed_at) } : {}),
    ...(row.source === "mcp" ? { fromClaude: true } : {}),
  }
}

export { aspectFromSettings } from "@shared/generation-result"
