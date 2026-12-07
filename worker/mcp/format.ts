import type { GenerationRow, ProjectRow } from "@shared/api"
import { LOCAL_URL_PREFIX } from "@shared/api"

/** What Claude sees for one generation: compact, no internal columns. */
export function formatGeneration(row: GenerationRow, folders?: Map<string, string>) {
  return {
    id: row.id,
    status: row.status,
    model: row.model_id,
    model_label: row.model_label,
    type: row.surface,
    prompt: row.prompt,
    settings: row.settings,
    folder_id: row.project_id,
    ...(folders && row.project_id ? { folder_path: folders.get(row.project_id) ?? null } : {}),
    results: row.urls.map((url) =>
      url.startsWith(LOCAL_URL_PREFIX) ? "(saved only in the browser that made it)" : url
    ),
    ...(row.error ? { error: row.error } : {}),
    created_at: row.created_at,
    ...(row.trashed_at ? { in_trash: true } : {}),
    made_from: row.source === "mcp" ? "claude" : "website",
  }
}

export function formatFolder(row: ProjectRow, path?: string) {
  return {
    id: row.id,
    name: row.name,
    ...(path ? { path } : {}),
    parent_id: row.parent_id,
    color: row.color,
    ...(row.description ? { description: row.description } : {}),
    updated_at: row.updated_at,
  }
}
