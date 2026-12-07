import type { GenerationRow, Provider } from "@shared/api"
import { getModel, parseSettings } from "@shared/catalog"
import { toPlatform } from "@shared/catalog/to-platform"
import type { GenerationPlane } from "@shared/catalog/types"
import {
  aspectFromSettings,
  settleResult,
  TERMINAL_STATUSES,
} from "@shared/generation-result"

import { adminDb, must } from "../lib/db"
import { errorMessage, HttpError } from "../lib/errors"
import { createHiggsfieldClient } from "../providers/higgsfield"
import type { ProviderStatus } from "../providers/types"
import { ProviderError } from "../providers/types"
import { createVivixClient } from "../providers/vivix"
import { providerLabel, readKey, requireKey } from "./keys"

/** A job still running after this long is given up on. */
const RUN_DEADLINE_MS = 60 * 60_000
const MAX_REFRESH = 50

export type SubmitInput = {
  plane: GenerationPlane
  projectId?: string | null
  source: "web" | "mcp"
}

/** Sends a job to its provider with the user's saved key and records it. */
export async function submitGeneration(
  env: Env,
  userId: string,
  input: SubmitInput
): Promise<GenerationRow> {
  let model
  try {
    model = getModel(input.plane.model)
  } catch {
    throw new HttpError(400, `Unknown model: ${input.plane.model}`)
  }
  const provider: Provider = model.provider ?? "higgsfield"
  if (provider === "google")
    throw new HttpError(
      400,
      "Google models run inside the website (their results are saved in your browser). Use them from the studio page."
    )

  const media = Object.values(input.plane.media ?? {}).flat()
  if (media.some((item) => !item || typeof item.url !== "string" || !item.url.startsWith("https://")))
    throw new HttpError(400, "Reference files must be public https links.")

  let plane: GenerationPlane
  let request
  try {
    plane = { ...input.plane, settings: parseSettings(model, input.plane.settings ?? {}) }
    request = toPlatform(plane)
  } catch (caught) {
    throw new HttpError(400, errorMessage(caught))
  }
  if (input.projectId) await requireProject(env, userId, input.projectId)

  const key = await requireKey(env, userId, provider)
  let queued
  try {
    if (provider === "vivix") {
      const { pe_mode, seed, ...job } = request.body
      queued = await createVivixClient(key).submit(request.path, job, {
        ...(pe_mode ? { pe_mode } : {}),
        ...(typeof seed === "number" ? { seed } : {}),
      })
    } else {
      queued = await createHiggsfieldClient(key, env.HF_API_BASE_URL).submit(
        request.path,
        request.body
      )
    }
  } catch (caught) {
    throw providerFailure(caught)
  }

  const rows = must(
    await adminDb(env)
      .from("generations")
      .insert({
        user_id: userId,
        request_id: queued.requestId,
        provider,
        surface: model.surface,
        model_id: model.id,
        model_label: model.label,
        prompt: plane.prompt.text,
        settings: plane.settings,
        project_id: input.projectId ?? null,
        aspect: aspectFromSettings(plane.settings),
        status: "running",
        source: input.source,
      })
      .select()
  ) as GenerationRow[]
  if (input.projectId) await touchProject(env, userId, input.projectId)
  return rows[0]!
}

/**
 * Asks the providers about running jobs and saves any that finished.
 * `ids` limits the check to those rows; their current rows are returned.
 */
export async function refreshGenerations(
  env: Env,
  userId: string,
  ids?: string[]
): Promise<GenerationRow[]> {
  const db = adminDb(env)
  let query = db.from("generations").select().eq("user_id", userId)
  query = ids?.length
    ? query.in("id", ids.slice(0, MAX_REFRESH))
    : query.eq("status", "running").limit(MAX_REFRESH)
  const rows = must(await query) as GenerationRow[]

  const keys = new Map<Provider, Promise<string | null>>()
  const keyFor = (provider: Provider) => {
    if (!keys.has(provider)) keys.set(provider, readKey(env, userId, provider))
    return keys.get(provider)!
  }

  return Promise.all(
    rows.map(async (row) => {
      if (row.status !== "running" || row.provider === "google") return row
      const patch = await checkRow(env, row, keyFor)
      if (!patch) return row
      const updated = must(
        await db
          .from("generations")
          .update(patch)
          .eq("id", row.id)
          .eq("user_id", userId)
          .eq("status", "running")
          .select()
      ) as GenerationRow[]
      return updated[0] ?? row
    })
  )
}

async function checkRow(
  env: Env,
  row: GenerationRow,
  keyFor: (provider: Provider) => Promise<string | null>
): Promise<Partial<GenerationRow> | null> {
  const expired = Date.now() - Date.parse(row.created_at) > RUN_DEADLINE_MS
  const key = await keyFor(row.provider)
  if (!key)
    return expired
      ? { status: "failed", error: `No ${providerLabel(row.provider)} key to check this job.` }
      : null
  let result: ProviderStatus
  try {
    result =
      row.provider === "vivix"
        ? await createVivixClient(key).status(row.request_id)
        : await createHiggsfieldClient(key, env.HF_API_BASE_URL).status(row.request_id)
  } catch (caught) {
    if (caught instanceof ProviderError && caught.status === 404)
      return { status: "failed", error: "The provider no longer knows this job." }
    return expired ? { status: "failed", error: "Timed out waiting for the provider." } : null
  }
  if (!TERMINAL_STATUSES.has(result.status))
    return expired ? { status: "failed", error: "Timed out waiting for the provider." } : null
  const settled = settleResult(result)
  return settled.status === "completed"
    ? { status: "completed", urls: settled.urls, error: null }
    : { status: "failed", error: settled.error }
}

export async function cancelGeneration(
  env: Env,
  userId: string,
  id: string
): Promise<GenerationRow> {
  const db = adminDb(env)
  const rows = must(
    await db.from("generations").select().eq("user_id", userId).eq("id", id).limit(1)
  ) as GenerationRow[]
  const row = rows[0]
  if (!row) throw new HttpError(404, "Generation not found.")
  if (row.status !== "running") return row
  if (row.provider !== "higgsfield")
    throw new HttpError(400, `${providerLabel(row.provider)} jobs can't be cancelled once submitted.`)
  try {
    const key = await requireKey(env, userId, "higgsfield")
    await createHiggsfieldClient(key, env.HF_API_BASE_URL).cancel(row.request_id)
  } catch (caught) {
    throw providerFailure(caught)
  }
  const updated = must(
    await db
      .from("generations")
      .update({ status: "failed", error: "Canceled" })
      .eq("id", id)
      .eq("user_id", userId)
      .select()
  ) as GenerationRow[]
  return updated[0] ?? row
}

export async function requireProject(env: Env, userId: string, projectId: string): Promise<void> {
  const rows = must(
    await adminDb(env)
      .from("projects")
      .select("id")
      .eq("user_id", userId)
      .eq("id", projectId)
      .limit(1)
  )
  if (!rows.length) throw new HttpError(404, "Folder not found.")
}

export async function touchProject(env: Env, userId: string, projectId: string): Promise<void> {
  await adminDb(env)
    .from("projects")
    .update({ updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", projectId)
}

function providerFailure(caught: unknown): HttpError {
  if (caught instanceof HttpError) return caught
  if (caught instanceof ProviderError)
    return new HttpError(caught.status >= 500 ? 502 : 400, caught.message)
  console.error("[provider]", errorMessage(caught))
  return new HttpError(502, "The provider could not be reached. Try again.")
}
