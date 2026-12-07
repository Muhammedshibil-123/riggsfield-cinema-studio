import { mediaKindFromMime, requireUploadContentType } from "@shared/upload-contract"

import { createRouter, jsonBody, requireUser } from "../lib/app"
import { HttpError } from "../lib/errors"
import { createHiggsfieldClient } from "../providers/higgsfield"
import { ProviderError } from "../providers/types"
import { createVivixClient, VIVIX_MAX_UPLOAD_BYTES } from "../providers/vivix"
import { requireKey } from "../services/keys"

/**
 * Reference files go to the provider's own storage, never ours.
 * Higgsfield: the browser gets a signed URL and uploads directly.
 * Vivix: the Worker streams the file through (Vivix has no browser upload).
 */
export const uploadRoutes = createRouter()
  .use(requireUser)
  .post("/higgsfield", async (c) => {
    const { contentType } = await jsonBody(c.req.raw)
    const key = await requireKey(c.env, c.var.userId, "higgsfield")
    try {
      return c.json(await createHiggsfieldClient(key, c.env.HF_API_BASE_URL).createUpload(contentType))
    } catch (caught) {
      throw asHttp(caught)
    }
  })
  .post("/vivix", async (c) => {
    let type: string
    try {
      type = requireUploadContentType(c.req.header("Content-Type")?.split(";")[0]?.trim())
    } catch (caught) {
      throw new HttpError(400, (caught as Error).message)
    }
    const size = Number(c.req.header("Content-Length"))
    if (!Number.isFinite(size) || size <= 0) throw new HttpError(411, "Upload size is missing.")
    if (size > VIVIX_MAX_UPLOAD_BYTES)
      throw new HttpError(413, `Files up to ${Math.floor(VIVIX_MAX_UPLOAD_BYTES / 1024 / 1024)} MB can be uploaded.`)
    const body = c.req.raw.body
    if (!body) throw new HttpError(400, "No file in upload.")
    const name = decodeURIComponent(c.req.header("X-File-Name") ?? "upload")
    const key = await requireKey(c.env, c.var.userId, "vivix")
    try {
      const url = await createVivixClient(key).upload(body, size, name, type, mediaKindFromMime(type))
      return c.json({ url })
    } catch (caught) {
      throw asHttp(caught)
    }
  })

function asHttp(caught: unknown): HttpError {
  if (caught instanceof HttpError) return caught
  if (caught instanceof ProviderError) return new HttpError(caught.status >= 500 ? 502 : 400, caught.message)
  return new HttpError(502, (caught as Error).message || "Upload failed. Try again.")
}
