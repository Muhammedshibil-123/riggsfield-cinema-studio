import { useEffect } from "react"
import { create } from "zustand"

import type { GenerationRow, RefreshResponse, SubmitResponse } from "@shared/api"
import { getModel } from "@shared/catalog"
import { toPlatform } from "@shared/catalog/to-platform"
import type { GenerationPlane } from "@shared/catalog/types"

import { api, errorText } from "@/lib/api"
import { deleteLocalFiles } from "@/lib/local-media"
import { currentUserId, supabase } from "@/lib/supabase"

import { runGoogleJob } from "./google-runner"
import { aspectFromSettings, rowToRecord, type RunRecord } from "./history"
import { check, reportWriteError } from "./sync-errors"
import { withProviderMedia } from "./uploads"

const POLL_MS = 5000
/** A Google job still "running" after this long was cut off (the tab closed). */
const GOOGLE_STALE_MS = 30 * 60_000

type RunsState = {
  records: RunRecord[]
  loaded: boolean
  error: string | null
}

/** Every generation of the signed-in user, newest first. sync.ts fills and
    live-updates it; the functions below change it. */
export const useRunStore = create<RunsState>()(() => ({ records: [], loaded: false, error: null }))

const setError = (error: string | null) => useRunStore.setState({ error })

function sortNewest(records: RunRecord[]) {
  return records.sort((a, b) => b.createdAt - a.createdAt)
}

/** Adds or replaces records (from the API, Supabase or live updates). */
export function upsertRecords(records: RunRecord[]): void {
  if (!records.length) return
  useRunStore.setState((s) => {
    const byId = new Map(s.records.map((r) => [r.id, r]))
    for (const record of records) byId.set(record.id, record)
    return { records: sortNewest([...byId.values()]) }
  })
}

export function upsertRows(rows: GenerationRow[]): void {
  upsertRecords(rows.map(rowToRecord))
}

export function dropRecords(ids: readonly string[]): void {
  const targets = new Set(ids)
  useRunStore.setState((s) => ({ records: s.records.filter((r) => !targets.has(r.id)) }))
}

function patchLocal(ids: readonly string[], patch: (r: RunRecord) => RunRecord) {
  const targets = new Set(ids)
  useRunStore.setState((s) => ({ records: s.records.map((r) => (targets.has(r.id) ? patch(r) : r)) }))
}

/** Google jobs this tab is running right now. */
const googleRunning = new Set<string>()

async function submit(plane: GenerationPlane, projectId?: string): Promise<RunRecord | null> {
  setError(null)
  try {
    const model = getModel(plane.model)
    if (model.provider === "google") return await submitGoogle(plane, projectId)
    const ready = await withProviderMedia(plane, model.provider ?? "higgsfield")
    const { generation } = await api<SubmitResponse>("/api/generations", {
      json: { plane: ready, projectId: projectId ?? null },
    })
    const record = rowToRecord(generation)
    upsertRecords([record])
    return record
  } catch (caught) {
    setError(errorText(caught))
    return null
  }
}

/** Google: the row is written here, the job runs in this tab, the result stays in this browser. */
async function submitGoogle(plane: GenerationPlane, projectId?: string): Promise<RunRecord> {
  const model = getModel(plane.model)
  const request = toPlatform(plane)
  const userId = await currentUserId()
  const { data } = check(
    await supabase()
      .from("generations")
      .insert({
        user_id: userId,
        request_id: `google:${crypto.randomUUID()}`,
        provider: "google",
        surface: model.surface,
        model_id: model.id,
        model_label: model.label,
        prompt: plane.prompt.text,
        settings: plane.settings,
        project_id: projectId ?? null,
        aspect: aspectFromSettings(plane.settings),
        status: "running",
        source: "web",
      })
      .select()
      .single()
  )
  const record = rowToRecord(data as GenerationRow)
  upsertRecords([record])
  googleRunning.add(record.id)
  void runGoogleJob(request)
    .then((url) => finishGoogle(record.id, { status: "completed", urls: [url], error: null }))
    .catch((caught: unknown) => finishGoogle(record.id, { status: "failed", error: errorText(caught) }))
    .finally(() => googleRunning.delete(record.id))
  return record
}

async function finishGoogle(id: string, patch: Partial<GenerationRow>) {
  try {
    const { data } = check(await supabase().from("generations").update(patch).eq("id", id).select().single())
    upsertRows([data as GenerationRow])
  } catch (caught) {
    reportWriteError(caught, "Could not save the Google result")
  }
}

/** Marks Google jobs that no tab is running any more as failed. */
export function failStaleGoogleJobs(): void {
  const stale = useRunStore
    .getState()
    .records.filter(
      (r) =>
        r.provider === "google" &&
        r.status === "running" &&
        !googleRunning.has(r.id) &&
        Date.now() - r.createdAt > GOOGLE_STALE_MS
    )
  for (const r of stale)
    void finishGoogle(r.id, { status: "failed", error: "The page was closed before this Google job finished." })
}

async function cancel(id: string): Promise<void> {
  const record = useRunStore.getState().records.find((r) => r.id === id)
  if (!record || record.status !== "running") return
  try {
    const { generation } = await api<SubmitResponse>(`/api/generations/${id}/cancel`, { method: "POST" })
    upsertRows([generation])
  } catch (caught) {
    setError(errorText(caught))
  }
}

/** Deletes runs for good (and their files saved in this browser). */
function remove(ids: readonly string[]): void {
  if (!ids.length) return
  const targets = new Set(ids)
  const local = useRunStore.getState().records.filter((r) => targets.has(r.id)).flatMap((r) => r.urls)
  dropRecords(ids)
  void (async () => {
    try {
      check(await supabase().from("generations").delete().in("id", [...ids]))
      await deleteLocalFiles(local).catch(() => {})
    } catch (caught) {
      reportWriteError(caught, "Could not delete")
    }
  })()
}

/** Moves runs to Trash (`trashed` true) or back out of it. */
function setTrashed(ids: readonly string[], trashed: boolean): void {
  if (!ids.length) return
  const time = Date.now()
  patchLocal(ids, (r) => {
    const next: RunRecord = { ...r }
    if (trashed) next.trashedAt = time
    else delete next.trashedAt
    return next
  })
  void (async () => {
    try {
      check(
        await supabase()
          .from("generations")
          .update({ trashed_at: trashed ? new Date(time).toISOString() : null })
          .in("id", [...ids])
      )
    } catch (caught) {
      reportWriteError(caught, trashed ? "Could not move to Trash" : "Could not restore")
    }
  })()
}

/** Files runs into a folder; `projectId` undefined takes them out of every folder. */
function move(ids: readonly string[], projectId: string | undefined): void {
  if (!ids.length) return
  patchLocal(ids, (r) => {
    const next: RunRecord = { ...r }
    if (projectId) next.projectId = projectId
    else delete next.projectId
    return next
  })
  void (async () => {
    try {
      check(
        await supabase()
          .from("generations")
          .update({ project_id: projectId ?? null })
          .in("id", [...ids])
      )
    } catch (caught) {
      reportWriteError(caught, "Could not move")
    }
  })()
}

let polling = false

/** Asks the Worker to check unfinished Higgsfield/Vivix jobs (including ones
    Claude started) and saves what finished. */
async function pollOnce(): Promise<void> {
  if (polling) return
  const ids = useRunStore
    .getState()
    .records.filter((r) => r.status === "running" && r.provider !== "google")
    .slice(0, 50)
    .map((r) => r.id)
  if (!ids.length) return
  polling = true
  try {
    const { generations } = await api<RefreshResponse>("/api/generations/refresh", { json: { ids } })
    upsertRows(generations)
  } catch {
    /* a dropped round is retried on the next tick */
  } finally {
    polling = false
  }
}

const actions = {
  submit,
  cancel,
  remove,
  setTrashed,
  move,
  setError,
}

/** The studio's generation controller. */
export function useRuns() {
  const records = useRunStore((s) => s.records)
  const loaded = useRunStore((s) => s.loaded)
  const error = useRunStore((s) => s.error)
  const anyRunning = records.some((r) => r.status === "running" && r.provider !== "google")

  useEffect(() => {
    if (!anyRunning) return
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void pollOnce()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [anyRunning])

  return {
    records,
    running: records.filter((r) => r.status === "running"),
    loaded,
    error,
    ...actions,
  }
}
