import {
  asRecord,
  cleanApiKey,
  ProviderError,
  readBody,
  type ProviderStatus,
  type QueuedGeneration,
} from "./types"

/** Vivix ids carry a "vivix:" prefix so one status loop can tell them apart. */
export const VIVIX_PREFIX = "vivix:"
const VIVIX_BASE_URL = "https://api.vivix.ai"
/** Largest reference file the Worker streams through to Vivix. */
export const VIVIX_MAX_UPLOAD_BYTES = 95 * 1024 * 1024

export function createVivixClient(apiKey: string) {
  const auth = `Bearer ${cleanApiKey(apiKey)}`

  async function call(method: "GET" | "POST", path: string, init: RequestInit = {}) {
    const response = await fetch(`${VIVIX_BASE_URL}${path}`, {
      ...init,
      method,
      headers: { Authorization: auth, ...(init.headers as Record<string, string>) },
    })
    const envelope = asRecord(await readBody(response))
    const code = envelope.code
    if (!response.ok || (typeof code === "number" && code !== 0)) {
      const message =
        typeof envelope.message === "string" && envelope.message
          ? `Vivix: ${envelope.message}`
          : response.status === 401 || response.status === 403
            ? "Vivix rejected your API key. Update it in Settings."
            : `Vivix request failed (${response.status})`
      throw new ProviderError(response.ok ? 400 : response.status, message)
    }
    return asRecord(envelope.data)
  }

  return {
    async submit(
      model: string,
      job: Record<string, unknown>,
      extra: Record<string, unknown> = {}
    ): Promise<QueuedGeneration> {
      const data = await call("POST", "/v1/videos/jobs", {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, ...extra, jobs: [job] }),
      })
      const first = asRecord(Array.isArray(data.results) ? data.results[0] : null)
      const jobId = typeof first.job_id === "string" ? first.job_id : ""
      if (!jobId) throw new ProviderError(502, "Vivix response missing job_id")
      return { status: "queued", requestId: `${VIVIX_PREFIX}${jobId}` }
    },

    async status(requestId: string): Promise<ProviderStatus> {
      const jobId = requestId.slice(VIVIX_PREFIX.length)
      const data = await call("GET", `/v1/videos/jobs/${encodeURIComponent(jobId)}`)
      const raw = typeof data.status === "string" ? data.status : "unknown"
      const status =
        raw === "succeeded" ? "completed" : raw === "processing" ? "in_progress" : raw
      const videoUrl = typeof data.video_url === "string" ? data.video_url : undefined
      return {
        status,
        requestId,
        ...(status === "completed" && videoUrl ? { video: { url: videoUrl } } : {}),
        ...(data.error ? { error: data.error } : {}),
      }
    },

    /** Streams a file to Vivix storage without holding it in memory. */
    async upload(
      body: ReadableStream<Uint8Array>,
      size: number,
      name: string,
      contentType: string,
      kind: "image" | "audio" | "video"
    ): Promise<string> {
      const boundary = `----studio${crypto.randomUUID().replace(/-/g, "")}`
      const encoder = new TextEncoder()
      const safeName = name.replace(/[^\w.\- ]/g, "_").slice(0, 120) || "upload"
      const head = encoder.encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeName}"\r\nContent-Type: ${contentType}\r\n\r\n`
      )
      const tail = encoder.encode(`\r\n--${boundary}--\r\n`)
      const { readable, writable } = new FixedLengthStream(head.length + size + tail.length)
      const pump = (async () => {
        const writer = writable.getWriter()
        await writer.write(head)
        const reader = body.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          await writer.write(value)
        }
        await writer.write(tail)
        await writer.close()
      })()
      const [, data] = await Promise.all([
        pump,
        call("POST", `/v1/files/${kind}s`, {
          headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
          body: readable,
        }),
      ])
      if (typeof data.url !== "string")
        throw new ProviderError(502, "Vivix upload returned no url")
      return data.url
    },
  }
}
