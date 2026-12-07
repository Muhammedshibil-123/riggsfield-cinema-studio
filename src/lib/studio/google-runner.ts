import type { PlatformRequest } from "@shared/catalog/types"

import { apiFetch } from "@/lib/api"
import { isLocalUrl, readLocalFile, saveLocalFile } from "@/lib/local-media"

/**
 * Google Gemini models answer with the media itself, not a link, so they run
 * here in the browser: the Worker only adds the user's saved key (routes
 * /api/google/*). The result is saved in this browser and its address
 * (`/local-media/<id>`) is what the history row keeps.
 */
type GoogleJob = {
  prompt: string
  /** Reference or frame images, in the order the model should read them. */
  images: string[]
  responseFormat: { type: "image" | "video" } & Record<string, string>
}

type MediaBlock = { data?: string; uri?: string; mime_type?: string }

/** Runs one Google job to the end and returns the saved result's address. */
export async function runGoogleJob(request: PlatformRequest): Promise<string> {
  const job = request.body as unknown as GoogleJob
  const type = job.responseFormat.type
  const images = await Promise.all(job.images.map(loadImage))
  const response = await apiFetch("/api/google/interactions", {
    json: {
      model: request.path,
      input: images.length ? [...images, { type: "text", text: job.prompt }] : job.prompt,
      response_format: job.responseFormat,
    },
    headers: type === "image" ? { "Api-Revision": "2026-05-20" } : {},
  })
  const block = findMedia(await readJson(response), type)
  if (!block) throw new Error(`Google returned no ${type}. The prompt may have been blocked.`)
  const mimeType = block.mime_type ?? (type === "video" ? "video/mp4" : "image/jpeg")
  const blob = block.data ? base64ToBlob(block.data, mimeType) : await downloadFile(block.uri!, mimeType)
  return saveLocalFile(blob, `google-${type}`)
}

/** The last image/video block of the model_output steps. */
function findMedia(payload: unknown, type: string): MediaBlock | null {
  const steps = (payload as { steps?: unknown }).steps
  if (!Array.isArray(steps)) return null
  let found: MediaBlock | null = null
  for (const step of steps as { type?: string; content?: unknown }[]) {
    if (step.type !== "model_output" || !Array.isArray(step.content)) continue
    for (const block of step.content as (MediaBlock & { type?: string })[])
      if (block.type === type && (block.data || block.uri)) found = block
  }
  return found
}

/** Large videos come back as a Files API address: wait until ready, then download. */
async function downloadFile(uri: string, mimeType: string): Promise<Blob> {
  const fileId = /files\/([A-Za-z0-9_-]+)/.exec(uri)?.[1]
  if (!fileId) throw new Error("Google returned an unreadable file address.")
  for (let attempt = 0; attempt < 120; attempt++) {
    const file = (await readJson(await apiFetch(`/api/google/files/${fileId}`))) as { state?: string }
    if (file.state === "FAILED") throw new Error("Google could not render it.")
    if (file.state === "ACTIVE") break
    await new Promise((resolve) => setTimeout(resolve, 5000))
  }
  const response = await apiFetch(`/api/google/files/${fileId}/download`)
  if (!response.ok) await readJson(response)
  const blob = await response.blob()
  return blob.type ? blob : new Blob([blob], { type: mimeType })
}

async function readJson(response: Response): Promise<unknown> {
  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string } | string
  } | null
  if (!response.ok || !payload) {
    const message =
      typeof payload?.error === "string" ? payload.error : payload?.error?.message
    throw new Error(message ? `Google: ${message}` : `Google request failed (${response.status})`)
  }
  return payload
}

/** This browser's files are read from IndexedDB; anything else must be a public https file. */
async function loadImage(url: string) {
  let blob: Blob | null = null
  if (isLocalUrl(url)) blob = (await readLocalFile(url))?.blob ?? null
  else if (url.startsWith("https://")) {
    const response = await fetch(url, { credentials: "omit" }).catch(() => null)
    if (response?.ok) blob = await response.blob()
  }
  if (!blob) throw new Error("Could not read a reference image. Add it again.")
  return {
    type: "image",
    mime_type: blob.type.startsWith("image/") ? blob.type : "image/jpeg",
    data: await blobToBase64(blob),
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "")
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file."))
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(data: string, type: string): Blob {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type })
}
