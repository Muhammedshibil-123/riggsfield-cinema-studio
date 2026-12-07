import { Hono } from "hono"
import { createMiddleware } from "hono/factory"

import { bearerToken, userFromAccessToken } from "./auth"
import { HttpError } from "./errors"

export type AppEnv = { Bindings: Env; Variables: { userId: string } }

export const createRouter = () => new Hono<AppEnv>()

/** Requires a Supabase session (the website sends its access token). */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const token = bearerToken(c.req.header("Authorization"))
  const userId = token ? await userFromAccessToken(c.env, token) : null
  if (!userId) throw new HttpError(401, "Sign in again to continue.")
  c.set("userId", userId)
  await next()
})

/** Parses a JSON body into an object, or fails with a 400. */
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new HttpError(400, "Body must be JSON.")
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new HttpError(400, "Body must be a JSON object.")
  return body as Record<string, unknown>
}
