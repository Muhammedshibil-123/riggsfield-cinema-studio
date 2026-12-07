import {
  parseUploadTicket,
  requireUploadContentType,
  type UploadTicket,
} from "@shared/upload-contract"

import {
  asRecord,
  cleanApiKey,
  ProviderError,
  readBody,
  type ProviderStatus,
  type QueuedGeneration,
} from "./types"

const MODEL_PATH = /^[a-z0-9][a-z0-9._/-]*$/i

export function isModelPath(model: string): boolean {
  return MODEL_PATH.test(model) && !model.includes("..")
}

/** Higgsfield platform API. Prompts and signed URLs are never logged. */
export function createHiggsfieldClient(apiKey: string, baseUrl: string) {
  const base = baseUrl.replace(/\/$/, "")
  const auth = `Key ${cleanApiKey(apiKey)}`

  async function send(method: "GET" | "POST", path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: auth,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    const payload = await readBody(response)
    if (!response.ok) throw new ProviderError(response.status, messageFrom(response.status, payload))
    return payload
  }

  return {
    async createUpload(contentType: unknown): Promise<UploadTicket> {
      const type = requireUploadContentType(contentType)
      return parseUploadTicket(
        await send("POST", "/files/generate-upload-url", { content_type: type }),
        type
      )
    },
    async submit(model: string, input: Record<string, unknown>): Promise<QueuedGeneration> {
      if (!isModelPath(model)) throw new ProviderError(400, "Invalid model")
      const data = asRecord(await send("POST", `/${model}`, input))
      const requestId = typeof data.request_id === "string" ? data.request_id : ""
      if (!requestId) throw new ProviderError(502, "Higgsfield response missing request_id")
      return {
        status: typeof data.status === "string" ? data.status : "queued",
        requestId,
      }
    },
    async status(requestId: string): Promise<ProviderStatus> {
      const data = asRecord(
        await send("GET", `/requests/${encodeURIComponent(requestId)}/status`)
      )
      const images = Array.isArray(data.images)
        ? data.images.flatMap((item) => {
            const url = asRecord(item).url
            return typeof url === "string" ? [{ url }] : []
          })
        : []
      const videoUrl = asRecord(data.video).url
      return {
        status: typeof data.status === "string" ? data.status : "unknown",
        requestId,
        ...(images.length ? { images } : {}),
        ...(typeof videoUrl === "string" ? { video: { url: videoUrl } } : {}),
        ...(data.error !== undefined ? { error: data.error } : {}),
      }
    },
    /** Queued requests only; Higgsfield answers 202 and the status turns "canceled". */
    async cancel(requestId: string): Promise<void> {
      await send("POST", `/requests/${encodeURIComponent(requestId)}/cancel`, {})
    },
  }
}

function messageFrom(status: number, body: unknown): string {
  const detail = asRecord(body).detail
  if (typeof detail === "string" && detail) return `Higgsfield: ${detail}`
  if (status === 401 || status === 403)
    return "Higgsfield rejected your API key. Update it in Settings."
  if (status === 429) return "Higgsfield rate limit reached. Wait a moment and try again."
  return `Higgsfield request failed (${status})`
}
