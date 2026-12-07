import { isProvider } from "@shared/api"

import { createRouter, jsonBody, requireUser } from "../lib/app"
import { HttpError } from "../lib/errors"
import { deleteKey, keyStatus, saveKey } from "../services/keys"

/** Saved provider keys. The key itself never leaves the Worker again. */
export const keysRoutes = createRouter()
  .use(requireUser)
  .get("/", async (c) => c.json(await keyStatus(c.env, c.var.userId)))
  .put("/:provider", async (c) => {
    const provider = c.req.param("provider")
    if (!isProvider(provider)) throw new HttpError(404, "Unknown provider.")
    const { apiKey } = await jsonBody(c.req.raw)
    if (typeof apiKey !== "string") throw new HttpError(400, "Enter an API key")
    await saveKey(c.env, c.var.userId, provider, apiKey)
    return c.json(await keyStatus(c.env, c.var.userId))
  })
  .delete("/:provider", async (c) => {
    const provider = c.req.param("provider")
    if (!isProvider(provider)) throw new HttpError(404, "Unknown provider.")
    await deleteKey(c.env, c.var.userId, provider)
    return c.json(await keyStatus(c.env, c.var.userId))
  })
