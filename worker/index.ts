import { Hono } from "hono"

import type { PublicConfig } from "@shared/api"

import type { AppEnv } from "./lib/app"
import { bearerToken, userFromMcpToken } from "./lib/auth"
import { adminDb } from "./lib/db"
import { errorMessage, HttpError } from "./lib/errors"
import { handleMcp } from "./mcp/server"
import { generationRoutes } from "./routes/generations"
import { googleRoutes } from "./routes/google"
import { keysRoutes } from "./routes/keys"
import { mcpTokenRoutes } from "./routes/mcp-tokens"
import { uploadRoutes } from "./routes/uploads"

const app = new Hono<AppEnv>()

app.onError((error, c) => {
  if (error instanceof HttpError) return c.json({ error: error.message }, error.status as 400)
  console.error("[worker]", errorMessage(error))
  return c.json({ error: "Something went wrong on the server. Try again." }, 500)
})

app.use("/api/*", async (c, next) => {
  await next()
  c.header("Cache-Control", "no-store")
})

/** Public Supabase settings the website needs to sign people in. */
app.get("/api/config", (c) =>
  c.json({ supabaseUrl: c.env.SUPABASE_URL, supabaseAnonKey: c.env.SUPABASE_ANON_KEY } satisfies PublicConfig)
)

/** Touches the database; the daily keep-alive job calls this. */
app.get("/api/health", async (c) => {
  const { error } = await adminDb(c.env).rpc("ping")
  if (error) throw new HttpError(503, "Database unreachable.")
  return c.json({ ok: true })
})

app.route("/api/keys", keysRoutes)
app.route("/api/generations", generationRoutes)
app.route("/api/uploads", uploadRoutes)
app.route("/api/google", googleRoutes)
app.route("/api/mcp-tokens", mcpTokenRoutes)
app.all("/api/*", (c) => c.json({ error: "Not found" }, 404))

/** Claude connector: /mcp with a Bearer token. */
async function mcp(request: Request, env: Env, token: string | null) {
  const userId = token ? await userFromMcpToken(env, token) : null
  if (!userId)
    return Response.json(
      { error: "Unknown or revoked connector token. Make a new one in the website's Settings." },
      { status: 401 }
    )
  return handleMcp(request, { env, userId, origin: new URL(request.url).origin })
}

app.all("/mcp", (c) => mcp(c.req.raw, c.env, bearerToken(c.req.header("Authorization"))))
app.all("/mcp/*", (c) => c.notFound())

export default app satisfies ExportedHandler<Env>
