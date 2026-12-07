import type { GenerationPlane } from "@shared/catalog/types"

import { createRouter, jsonBody, requireUser } from "../lib/app"
import { HttpError } from "../lib/errors"
import {
  cancelGeneration,
  refreshGenerations,
  submitGeneration,
} from "../services/generations"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const generationRoutes = createRouter()
  .use(requireUser)
  .post("/", async (c) => {
    const { plane, projectId } = await jsonBody(c.req.raw)
    if (!plane || typeof plane !== "object") throw new HttpError(400, "Missing generation details.")
    if (projectId !== undefined && projectId !== null && (typeof projectId !== "string" || !UUID.test(projectId)))
      throw new HttpError(400, "Invalid folder id.")
    const generation = await submitGeneration(c.env, c.var.userId, {
      plane: plane as GenerationPlane,
      projectId: (projectId as string | null | undefined) ?? null,
      source: "web",
    })
    return c.json({ generation })
  })
  .post("/refresh", async (c) => {
    const { ids } = await jsonBody(c.req.raw)
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !UUID.test(id)))
      throw new HttpError(400, "Invalid generation ids.")
    return c.json({
      generations: await refreshGenerations(c.env, c.var.userId, ids as string[]),
    })
  })
  .post("/:id/cancel", async (c) => {
    const id = c.req.param("id")
    if (!UUID.test(id)) throw new HttpError(400, "Invalid generation id.")
    return c.json({ generation: await cancelGeneration(c.env, c.var.userId, id) })
  })
