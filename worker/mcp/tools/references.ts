import { requireKey } from "../../services/keys"
import { createVivixClient } from "../../providers/vivix"
import { createHiggsfieldClient } from "../../providers/higgsfield"
import { parseUploadTicket } from "@shared/upload-contract"
import { adminDb, must } from "../../lib/db"
import { HttpError } from "../../lib/errors"
import { getGeneration } from "../../services/library"
import { defineTool } from "../types"
import { s } from "../schema"

export const referenceTools = [
  defineTool<{
    name: string
    category: string
    provider: "vivix" | "higgsfield"
    content_type: string
    data: string
    project_id?: string
  }>({
    name: "upload_story_reference",
    title: "Upload reference image",
    description: "Upload a small image selected in the reference library card.",
    inputSchema: s.object(
      {
        name: s.string("Reference name", { minLength: 1, maxLength: 160 }),
        category: s.enum("Type", ["character", "prop", "location", "frame"]),
        provider: s.enum("Upload provider", ["vivix", "higgsfield"]),
        content_type: s.enum("Image type", ["image/jpeg", "image/png", "image/webp", "image/gif"]),
        data: s.string("Base64 image, maximum 1 MiB", { minLength: 4, maxLength: 1398104 }),
        project_id: s.id("Project"),
      },
      ["name", "category", "provider", "content_type", "data"],
    ),
    async run(ctx, args) {
      let binary: string
      try {
        binary = atob(args.data)
      } catch {
        throw new HttpError(400, "Invalid image encoding.")
      }
      if (!binary.length || binary.length > 1048576)
        throw new HttpError(400, "Use the library page for larger images.")
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
      const key = await requireKey(ctx.env, ctx.userId, args.provider)
      let url: string
      if (args.provider === "vivix") {
        const ext = args.content_type.split("/")[1]
        url = await createVivixClient(key).upload(
          new Response(bytes).body!,
          bytes.length,
          args.name + "." + ext,
          args.content_type,
          "image",
        )
      } else {
        const ticket = parseUploadTicket(
          await createHiggsfieldClient(key, ctx.env.HF_API_BASE_URL).createUpload(args.content_type),
          args.content_type,
        )
        const sent = await fetch(ticket.upload_url, {
          method: "PUT",
          headers: ticket.upload_headers,
          body: bytes,
          redirect: "error",
        })
        if (!sent.ok) throw new HttpError(502, "Reference upload failed.")
        url = ticket.public_url
      }
      return must(
        await adminDb(ctx.env)
          .from("story_references")
          .insert({
            user_id: ctx.userId,
            project_id: args.project_id ?? null,
            name: args.name,
            category: args.category,
            url,
          })
          .select("id,name,category")
          .single(),
      )
    },
  }),
  defineTool<{ generation_id: string; name: string }>({
    name: "capture_last_frame",
    title: "Save the last frame for the next shot",
    description:
      "Open a card that extracts the last frame of a completed video and uploads it with the source provider. Check list_story_references for the named frame before starting the next shot. Requires a host with media decoding and a CORS-enabled video URL.",
    inputSchema: s.object(
      {
        generation_id: s.id("Prior video"),
        name: s.string("Unique continuity frame name", { minLength: 1, maxLength: 160 }),
      },
      ["generation_id", "name"],
    ),
    async run(ctx, args) {
      const row = await getGeneration(ctx.env, ctx.userId, args.generation_id)
      if (
        row.surface !== "video" ||
        row.status !== "completed" ||
        !row.urls[0]?.startsWith("https://") ||
        row.provider === "google"
      )
        throw new HttpError(400, "A completed provider-hosted video is required.")
      return {
        capture: { url: row.urls[0], name: args.name, provider: row.provider, project_id: row.project_id },
      }
    },
  }),
  defineTool<{ project_id?: string }>({
    name: "list_story_references",
    title: "Find story references",
    description:
      "Find named character sheets, props, locations and continuity frames. Use their IDs with generate. Includes a page for physical uploads.",
    annotations: { readOnlyHint: true },
    inputSchema: s.object({ project_id: s.id("Optional project filter") }),
    async run(ctx, args) {
      let query = adminDb(ctx.env)
        .from("story_references")
        .select("id,project_id,name,category,url")
        .eq("user_id", ctx.userId)
      if (args.project_id) query = query.eq("project_id", args.project_id)
      return {
        project_id: args.project_id ?? null,
        references: must(await query.order("name")),
        upload_page: ctx.origin + "/references",
      }
    },
  }),
  defineTool<{
    generation_id: string
    result_index?: number
    name: string
    category: string
    project_id?: string
  }>({
    name: "save_story_reference",
    title: "Save a generated sheet",
    description: "Save one completed image as a named reference for future shots.",
    inputSchema: s.object(
      {
        generation_id: s.id("Completed image generation"),
        result_index: s.int("Zero-based output index", 0),
        name: s.string("Reference name", { minLength: 1, maxLength: 160 }),
        category: s.enum("Reference type", ["character", "prop", "location", "frame"]),
        project_id: s.id("Project"),
      },
      ["generation_id", "name", "category"],
    ),
    async run(ctx, args) {
      const row = await getGeneration(ctx.env, ctx.userId, args.generation_id)
      const url = row.urls[args.result_index ?? 0]
      if (row.surface !== "image" || row.status !== "completed" || !url?.startsWith("https://"))
        throw new HttpError(400, "Choose a completed provider-hosted image.")
      return must(
        await adminDb(ctx.env)
          .from("story_references")
          .insert({
            user_id: ctx.userId,
            project_id: args.project_id ?? row.project_id,
            name: args.name,
            category: args.category,
            url,
          })
          .select("id,name,category")
          .single(),
      )
    },
  }),
]
