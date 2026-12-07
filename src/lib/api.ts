import { supabase } from "./supabase"

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

type ApiInit = {
  method?: string
  /** Sent as JSON. */
  json?: unknown
  /** Sent as-is (files). */
  body?: BodyInit
  headers?: Record<string, string>
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase().auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError(401, "You are signed out. Sign in again.")
  return { Authorization: `Bearer ${token}` }
}

/** Calls the Worker API as the signed-in user and returns the raw response. */
export async function apiFetch(path: string, init: ApiInit = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(await authHeader()), ...init.headers }
  let body = init.body
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json"
    body = JSON.stringify(init.json)
  }
  return fetch(path, {
    method: init.method ?? (body === undefined ? "GET" : "POST"),
    headers,
    body,
  })
}

/** Calls the Worker API and returns its JSON, throwing its error message. */
export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const res = await apiFetch(path, init)
  const payload = (await res.json().catch(() => null)) as unknown
  if (!res.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Request failed (${res.status}). Try again.`
    throw new ApiError(res.status, message)
  }
  return payload as T
}

export function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught)
}
