import { selectUploadAccount } from "./uploads"
import type { RealtimeChannel } from "@supabase/supabase-js"

import type { GenerationRow, ProjectRow, UserSettingsRow } from "@shared/api"

import { supabase } from "@/lib/supabase"

import { applyActive } from "./active"
import { applyFavorites } from "./favorites"
import { applyModelSettings } from "./model-settings"
import { applyPreferences } from "./preferences"
import { rowToProject, useProjects } from "./projects"
import { onReloadRequest } from "./sync-errors"
import { dropRecords, failStaleGoogleJobs, upsertRows, useRunStore } from "./use-runs"
import { clearPendingSettings, isSettingPending, type SettingsColumn } from "./user-settings"

/** History kept on screen; older rows stay in the database (Claude can list them). */
const HISTORY_LIMIT = 1000
/** Re-read everything when the tab comes back after this long (live updates can be missed while asleep). */
const STALE_MS = 60_000

let revision = 0
let channel: RealtimeChannel | null = null
let lastLoad = 0
let userId: string | null = null

const SETTINGS_APPLY: Record<SettingsColumn, (value: unknown) => void> = {
  preferences: applyPreferences,
  model_settings: applyModelSettings,
  active: applyActive,
  favorites: applyFavorites,
}

function applySettings(row: Partial<UserSettingsRow> | null) {
  for (const column of Object.keys(SETTINGS_APPLY) as SettingsColumn[])
    if (!isSettingPending(column)) SETTINGS_APPLY[column](row?.[column])
}

function sortProjects(rows: ProjectRow[]) {
  return rows.map(rowToProject).sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Reads the user's folders, history and settings from Supabase. */
export async function loadAll(): Promise<void> {
  if (!userId) return
  const current = revision
  lastLoad = Date.now()
  const db = supabase()
  const [projects, generations, settings] = await Promise.all([
    db.from("projects").select().order("updated_at", { ascending: false }),
    db.from("generations").select().order("created_at", { ascending: false }).limit(HISTORY_LIMIT),
    db.from("user_settings").select().maybeSingle(),
  ])
  if (current !== revision) return
  const error = projects.error ?? generations.error ?? settings.error
  if (error) throw new Error(error.message)
  useProjects.setState({ projects: sortProjects(projects.data as ProjectRow[]) })
  useRunStore.setState({ records: [], loaded: true })
  upsertRows(generations.data as GenerationRow[])
  applySettings(settings.data as UserSettingsRow | null)
  failStaleGoogleJobs()
}

function onProject(payload: { eventType: string; new: unknown; old: unknown }) {
  const state = useProjects.getState()
  if (payload.eventType === "DELETE") {
    const id = (payload.old as { id?: string }).id
    if (id) useProjects.setState({ projects: state.projects.filter((p) => p.id !== id) })
    return
  }
  const project = rowToProject(payload.new as ProjectRow)
  const others = state.projects.filter((p) => p.id !== project.id)
  useProjects.setState({ projects: [project, ...others].sort((a, b) => b.updatedAt - a.updatedAt) })
}

function onGeneration(payload: { eventType: string; new: unknown; old: unknown }) {
  if (payload.eventType === "DELETE") {
    const id = (payload.old as { id?: string }).id
    if (id) dropRecords([id])
    return
  }
  upsertRows([payload.new as GenerationRow])
}

function onVisible() {
  if (document.visibilityState === "visible" && Date.now() - lastLoad > STALE_MS)
    void loadAll().catch((caught) => console.error("[sync]", caught))
}

/** Loads the signed-in user's data and keeps it live. */
export async function startSync(id: string): Promise<void> {
  stopSync()
  const current = revision
  userId = id
  await selectUploadAccount(id)
  if (revision !== current) return
  onReloadRequest(() => void loadAll().catch((caught) => console.error("[sync]", caught)))
  await loadAll()
  if (revision !== current) return
  const filter = `user_id=eq.${id}`
  channel = supabase()
    .channel(`studio-${id}-${crypto.randomUUID()}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "projects", filter }, onProject)
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "projects" }, onProject)
    .on("postgres_changes", { event: "*", schema: "public", table: "generations", filter }, onGeneration)
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "generations" }, onGeneration)
    .on("postgres_changes", { event: "*", schema: "public", table: "user_settings", filter }, (payload) => {
      if (payload.eventType !== "DELETE") applySettings(payload.new as UserSettingsRow)
    })
    .subscribe((status) => {
      // After a dropped connection, catch up on anything missed.
      if (status === "SUBSCRIBED" && Date.now() - lastLoad > 5000)
        void loadAll().catch((caught) => console.error("[sync]", caught))
    })
  document.addEventListener("visibilitychange", onVisible)
}

/** Signing out: stop listening and forget the previous user's data. */
export function stopSync(): void {
  revision++
  selectUploadAccount()
  if (channel) void supabase().removeChannel(channel)
  channel = null
  userId = null
  onReloadRequest(null)
  document.removeEventListener("visibilitychange", onVisible)
  clearPendingSettings()
  useProjects.setState({ projects: [] })
  useRunStore.setState({ records: [], loaded: false, error: null })
  applySettings(null)
}
