import type { GenerationRow, ProjectRow, UserSettingsRow } from "@shared/api"
import { getModel, parseSettings } from "@shared/catalog"

import { adminDb, must } from "../lib/db"
import { errorMessage, HttpError } from "../lib/errors"
import { requireProject } from "./generations"

/** Folder colours the website offers; the first is the default. */
export const FOLDER_COLORS = [
  "#d4f53c",
  "#38d4e0",
  "#d4d4d8",
  "#8b7cf6",
  "#b45cf0",
  "#f0479a",
  "#f5c542",
] as const

/* ----------------------------- Folders ----------------------------- */

export async function listFolders(env: Env, userId: string): Promise<ProjectRow[]> {
  return must(
    await adminDb(env)
      .from("projects")
      .select()
      .eq("user_id", userId)
      .order("name")
  ) as ProjectRow[]
}

/** `folderId` plus every folder nested under it. */
export function descendantIds(folders: ProjectRow[], folderId: string): Set<string> {
  const out = new Set([folderId])
  let grew = true
  while (grew) {
    grew = false
    for (const f of folders)
      if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) {
        out.add(f.id)
        grew = true
      }
  }
  return out
}

export function folderPath(folders: ProjectRow[], id: string): string {
  const byId = new Map(folders.map((f) => [f.id, f]))
  const names: string[] = []
  let current = byId.get(id)
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    names.unshift(current.name)
    current = current.parent_id ? byId.get(current.parent_id) : undefined
  }
  return names.join(" / ")
}

export async function createFolder(
  env: Env,
  userId: string,
  input: { name: string; parentId?: string | null; color?: string | null; description?: string | null }
): Promise<ProjectRow> {
  if (input.parentId) await requireProject(env, userId, input.parentId)
  const rows = must(
    await adminDb(env)
      .from("projects")
      .insert({
        user_id: userId,
        name: cleanName(input.name),
        parent_id: input.parentId ?? null,
        color: cleanColor(input.color) ?? FOLDER_COLORS[0],
        description: input.description?.trim() || null,
      })
      .select()
  ) as ProjectRow[]
  return rows[0]!
}

export async function updateFolder(
  env: Env,
  userId: string,
  id: string,
  patch: { name?: string; color?: string | null; description?: string | null }
): Promise<ProjectRow> {
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.name !== undefined) update.name = cleanName(patch.name)
  if (patch.color !== undefined) update.color = cleanColor(patch.color)
  if (patch.description !== undefined) update.description = patch.description?.trim() || null
  const rows = must(
    await adminDb(env)
      .from("projects")
      .update(update)
      .eq("user_id", userId)
      .eq("id", id)
      .select()
  ) as ProjectRow[]
  if (!rows[0]) throw new HttpError(404, "Folder not found.")
  return rows[0]
}

/** Moves a folder under `parentId` (null = top level). Refuses cycles. */
export async function moveFolder(
  env: Env,
  userId: string,
  id: string,
  parentId: string | null
): Promise<ProjectRow> {
  const folders = await listFolders(env, userId)
  if (!folders.some((f) => f.id === id)) throw new HttpError(404, "Folder not found.")
  if (parentId) {
    if (!folders.some((f) => f.id === parentId)) throw new HttpError(404, "Target folder not found.")
    if (descendantIds(folders, id).has(parentId))
      throw new HttpError(400, "A folder cannot be moved inside itself.")
  }
  const rows = must(
    await adminDb(env)
      .from("projects")
      .update({ parent_id: parentId, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", id)
      .select()
  ) as ProjectRow[]
  return rows[0]!
}

/** Deletes one folder. Its subfolders and generations move up to its parent,
    the same as deleting from the website. */
export async function deleteFolder(env: Env, userId: string, id: string): Promise<void> {
  const db = adminDb(env)
  const folders = await listFolders(env, userId)
  const target = folders.find((f) => f.id === id)
  if (!target) throw new HttpError(404, "Folder not found.")
  const parent = target.parent_id
  must(
    await db.from("projects").update({ parent_id: parent }).eq("user_id", userId).eq("parent_id", id)
  )
  must(
    await db.from("generations").update({ project_id: parent }).eq("user_id", userId).eq("project_id", id)
  )
  must(await db.from("projects").delete().eq("user_id", userId).eq("id", id))
}

/* --------------------------- Generations --------------------------- */

export type GenerationFilter = {
  folderId?: string | null
  includeSubfolders?: boolean
  status?: "running" | "completed" | "failed"
  surface?: "image" | "video"
  modelId?: string
  search?: string
  trashed?: boolean
  favoritesOnly?: boolean
  limit?: number
  offset?: number
}

export async function listGenerations(
  env: Env,
  userId: string,
  filter: GenerationFilter
): Promise<{ items: GenerationRow[]; total: number | null }> {
  let query = adminDb(env)
    .from("generations")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (filter.folderId === null) query = query.is("project_id", null)
  else if (filter.folderId) {
    const ids = filter.includeSubfolders
      ? [...descendantIds(await listFolders(env, userId), filter.folderId)]
      : [filter.folderId]
    query = query.in("project_id", ids)
  }
  if (filter.status) query = query.eq("status", filter.status)
  if (filter.surface) query = query.eq("surface", filter.surface)
  if (filter.modelId) query = query.eq("model_id", filter.modelId)
  if (filter.search) query = query.ilike("prompt", `%${escapeLike(filter.search)}%`)
  query = filter.trashed ? query.not("trashed_at", "is", null) : query.is("trashed_at", null)
  if (filter.favoritesOnly) {
    const favorites = (await getSettings(env, userId)).favorites
    const runIds = [...new Set(favorites.map((f) => f.split(":")[0]!))]
    if (!runIds.length) return { items: [], total: 0 }
    query = query.in("id", runIds)
  }
  const limit = Math.min(Math.max(filter.limit ?? 20, 1), 100)
  const offset = Math.max(filter.offset ?? 0, 0)
  const result = await query.range(offset, offset + limit - 1)
  return { items: must(result) as GenerationRow[], total: result.count ?? null }
}

export async function getGeneration(env: Env, userId: string, id: string): Promise<GenerationRow> {
  const rows = must(
    await adminDb(env).from("generations").select().eq("user_id", userId).eq("id", id).limit(1)
  ) as GenerationRow[]
  if (!rows[0]) throw new HttpError(404, "Generation not found.")
  return rows[0]
}

export async function moveGenerations(
  env: Env,
  userId: string,
  ids: string[],
  folderId: string | null
): Promise<number> {
  if (folderId) await requireProject(env, userId, folderId)
  const rows = must(
    await adminDb(env)
      .from("generations")
      .update({ project_id: folderId })
      .eq("user_id", userId)
      .in("id", ids)
      .select("id")
  )
  return rows.length
}

export async function setGenerationsTrashed(
  env: Env,
  userId: string,
  ids: string[],
  trashed: boolean
): Promise<number> {
  const rows = must(
    await adminDb(env)
      .from("generations")
      .update({ trashed_at: trashed ? new Date().toISOString() : null })
      .eq("user_id", userId)
      .in("id", ids)
      .select("id")
  )
  return rows.length
}

/** Permanent. Only items already in Trash are deleted. */
export async function deleteGenerations(env: Env, userId: string, ids: string[]): Promise<number> {
  const rows = must(
    await adminDb(env)
      .from("generations")
      .delete()
      .eq("user_id", userId)
      .in("id", ids)
      .not("trashed_at", "is", null)
      .select("id")
  )
  return rows.length
}

/* ----------------------------- Settings ---------------------------- */

const EMPTY_SETTINGS = {
  preferences: {},
  model_settings: {},
  active: {},
  favorites: [] as string[],
}

export async function getSettings(env: Env, userId: string): Promise<UserSettingsRow> {
  const rows = must(
    await adminDb(env).from("user_settings").select().eq("user_id", userId).limit(1)
  ) as UserSettingsRow[]
  return rows[0] ?? { user_id: userId, ...EMPTY_SETTINGS, updated_at: new Date(0).toISOString() }
}

export async function saveSettings(
  env: Env,
  userId: string,
  patch: Partial<Pick<UserSettingsRow, "preferences" | "model_settings" | "active" | "favorites">>
): Promise<UserSettingsRow> {
  const current = await getSettings(env, userId)
  const rows = must(
    await adminDb(env)
      .from("user_settings")
      .upsert({
        user_id: userId,
        preferences: patch.preferences ?? current.preferences,
        model_settings: patch.model_settings ?? current.model_settings,
        active: patch.active ?? current.active,
        favorites: patch.favorites ?? current.favorites,
        updated_at: new Date().toISOString(),
      })
      .select()
  ) as UserSettingsRow[]
  return rows[0]!
}

/** Validates one model's default settings against the catalog. */
export function checkModelSettings(modelId: string, settings: Record<string, unknown>) {
  try {
    const model = getModel(modelId)
    const unknown = Object.keys(settings).filter((k) => !(k in model.settings))
    if (unknown.length)
      throw new Error(
        `${model.label} has no setting ${unknown.join(", ")}. Its settings: ${Object.keys(model.settings).join(", ")}`
      )
    const merged = parseSettings(model, settings)
    return { model, settings: Object.fromEntries(Object.keys(settings).map((k) => [k, merged[k]])) }
  } catch (caught) {
    throw new HttpError(400, errorMessage(caught))
  }
}

function cleanName(name: string): string {
  const trimmed = name.trim().slice(0, 200)
  if (!trimmed) throw new HttpError(400, "A folder name is required.")
  return trimmed
}

function cleanColor(color: string | null | undefined): string | null | undefined {
  if (color === undefined || color === null) return color
  if (!/^#[0-9a-fA-F]{6}$/.test(color))
    throw new HttpError(400, `Colour must look like #d4f53c. Website colours: ${FOLDER_COLORS.join(", ")}`)
  return color.toLowerCase()
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`)
}
