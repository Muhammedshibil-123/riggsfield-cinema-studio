export type QueuedGeneration = { status: string; requestId: string }

export type ProviderStatus = {
  status: string
  requestId: string
  images?: Array<{ url: string }>
  video?: { url: string }
  error?: unknown
}

/** A provider answered with an error. `status` is its HTTP status. */
export class ProviderError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "ProviderError"
    this.status = status
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

/** Keys are pasted by people: refuse spaces and control characters early. */
export function cleanApiKey(apiKey: string): string {
  const key = apiKey.trim()
  if (!key) throw new ProviderError(400, "Enter an API key")
  if (/[^\x21-\x7E]/.test(key))
    throw new ProviderError(400, "Paste the API key exactly as copied, with no spaces")
  return key
}
