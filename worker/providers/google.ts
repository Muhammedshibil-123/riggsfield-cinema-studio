import { cleanApiKey, ProviderError } from "./types"

/**
 * Google Gemini models answer with the media bytes, not a link, so the
 * browser runs those jobs and keeps the results itself. The Worker only adds
 * the user's key and streams Google's answer back untouched (no parsing, so
 * large videos cost almost no CPU).
 */
const BASE = "https://generativelanguage.googleapis.com/v1beta"
const FILE_ID = /^[A-Za-z0-9_-]{1,128}$/

export async function proxyGoogle(
  apiKey: string,
  request: Request,
  target: { kind: "interactions" } | { kind: "file" | "download"; fileId: string }
): Promise<Response> {
  const headers = new Headers({ "x-goog-api-key": cleanApiKey(apiKey) })
  let url: string
  let init: RequestInit
  if (target.kind === "interactions") {
    url = `${BASE}/interactions`
    headers.set("Content-Type", "application/json")
    const revision = request.headers.get("Api-Revision")
    if (revision && /^[\d-]{1,20}$/.test(revision)) headers.set("Api-Revision", revision)
    init = { method: "POST", headers, body: request.body }
  } else {
    if (!FILE_ID.test(target.fileId)) throw new ProviderError(400, "Invalid file id")
    url =
      target.kind === "file"
        ? `${BASE}/files/${target.fileId}`
        : `${BASE}/files/${target.fileId}:download?alt=media`
    init = { method: "GET", headers }
  }
  const upstream = await fetch(url, init)
  const out = new Headers({ "Cache-Control": "no-store" })
  const type = upstream.headers.get("Content-Type")
  if (type) out.set("Content-Type", type)
  const length = upstream.headers.get("Content-Length")
  if (length) out.set("Content-Length", length)
  return new Response(upstream.body, { status: upstream.status, headers: out })
}
