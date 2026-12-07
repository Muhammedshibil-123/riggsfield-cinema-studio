import { createRouter, requireUser } from "../lib/app"
import { proxyGoogle } from "../providers/google"
import { requireKey } from "../services/keys"

/** Passes Google calls through with the user's saved key (see providers/google.ts). */
export const googleRoutes = createRouter()
  .use(requireUser)
  .post("/interactions", async (c) =>
    proxyGoogle(await requireKey(c.env, c.var.userId, "google"), c.req.raw, { kind: "interactions" })
  )
  .get("/files/:id", async (c) =>
    proxyGoogle(await requireKey(c.env, c.var.userId, "google"), c.req.raw, {
      kind: "file",
      fileId: c.req.param("id"),
    })
  )
  .get("/files/:id/download", async (c) =>
    proxyGoogle(await requireKey(c.env, c.var.userId, "google"), c.req.raw, {
      kind: "download",
      fileId: c.req.param("id"),
    })
  )
