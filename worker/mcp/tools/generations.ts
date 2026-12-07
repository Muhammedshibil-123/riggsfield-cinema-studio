import type { GenerationRow } from "@shared/api"
import { inferInputMode, REFERENCE_ROLE, groupMedia } from "@shared/catalog/media-inputs"
import type { MediaItem, MediaKind, MediaRole, ModelEntry } from "@shared/catalog/types"

import { adminDb, must } from "../../lib/db"
import { HttpError } from "../../lib/errors"
import { cancelGeneration, refreshGenerations, submitGeneration } from "../../services/generations"
import {
  deleteGenerations,
  folderPath,
  getGeneration,
  getSettings,
  listFolders,
  listGenerations,
  moveGenerations,
  saveSettings,
  setGenerationsTrashed,
} from "../../services/library"
import { formatGeneration } from "../format"
import { s } from "../schema"
import { defineTool, type ToolContext } from "../types"
import { modelOrThrow } from "./models"

const ROLES = ["start", "end", "reference", "video", "audio", "source"] as const

type MediaInput = { url: string; role?: MediaRole; kind?: MediaKind }

function guessKind(url: string): MediaKind {
  const path = url.split("?")[0]!.toLowerCase()
  if (/\.(mp4|mov|webm|m4v)$/.test(path)) return "video"
  if (/\.(wav|mp3|m4a|aac|ogg)$/.test(path)) return "audio"
  return "image"
}

/** Fills in the slot for links given without one. */
function toMediaItems(model: ModelEntry, inputs: MediaInput[]): MediaItem[] {
  return inputs.map((input, index) => {
    const kind = input.kind ?? guessKind(input.url)
    let role = input.role
    if (!role) {
      const preferred = REFERENCE_ROLE[kind]
      role =
        (model.roles[preferred] ?? 0) > 0
          ? preferred
          : kind === "image" && (model.roles.start ?? 0) > 0
            ? "start"
            : kind === "video" && (model.roles.source ?? 0) > 0
              ? "source"
              : preferred
    }
    return { id: `mcp-${index}`, url: input.url, role, kind }
  })
}

async function folderNames(ctx: ToolContext) {
  const folders = await listFolders(ctx.env, ctx.userId)
  return new Map(folders.map((f) => [f.id, folderPath(folders, f.id)]))
}

export const generationTools = [
  defineTool<{
    model_id: string
    prompt?: string
    settings?: Record<string, unknown>
    start_frame_id?: string
    reference_ids?: string[]
    media?: MediaInput[]
    folder_id?: string
    count?: number
  }>({
    name: "generate",
    title: "Generate image or video",
    description:
      "Start an image or video generation with the user's own saved API key (it costs money on their provider account). Settings not given use the user's saved defaults for that model, then the model defaults. Returns at once with generation ids and shows a live card in the chat that updates itself when the result is ready (videos usually take 1-5 minutes).",
    inputSchema: s.object(
      {
        model_id: s.string("Model id from list_models, e.g. kling-3-pro or vivix-w1.2."),
        prompt: s.string("What to create.", { maxLength: 20000 }),
        settings: {
          type: "object",
          properties: {},
          description: 'Model settings, e.g. {"duration": 10, "aspectRatio": "9:16"}. See get_model.',
        },
        start_frame_id: s.id("Saved continuity frame to use in the start slot."),
        reference_ids: s.ids("Saved character, prop, location or continuity sheet IDs for this shot."),
        media: {
          type: "array",
          maxItems: 20,
          description: "Reference files as public https links.",
          items: s.object(
            {
              url: s.string("Public https link to the file."),
              role: s.enum(
                "Slot: start / end frame, reference image, video, audio or source video. Guessed when left out.",
                ROLES,
              ),
              kind: s.enum("File type. Guessed from the link when left out.", ["image", "video", "audio"]),
            },
            ["url"],
          ),
        },
        folder_id: s.id("Folder or project to file the result into."),
        count: s.int("How many results (each is a separate paid request).", 1, 4),
      },
      ["model_id"],
    ),
    annotations: { openWorldHint: true },
    async run(ctx, args) {
      const model = modelOrThrow(args.model_id)
      const saved = (await getSettings(ctx.env, ctx.userId)).model_settings[model.id] ?? {}
      const ids = [
        ...new Set([...(args.start_frame_id ? [args.start_frame_id] : []), ...(args.reference_ids ?? [])]),
      ]
      const inputs = [...(args.media ?? [])]
      if (ids.length) {
        const sheets = must(
          await adminDb(ctx.env)
            .from("story_references")
            .select("id,url")
            .eq("user_id", ctx.userId)
            .in("id", ids),
        )
        for (const id of ids) {
          const sheet = sheets.find((row) => row.id === id)
          if (!sheet) throw new HttpError(400, "A required story reference is missing.")
          if (!inputs.some((item) => item.url === sheet.url))
            inputs.push({
              url: sheet.url,
              kind: "image",
              ...(id === args.start_frame_id ? { role: "start" as const } : {}),
            })
        }
      }
      const media = toMediaItems(model, inputs)
      const mode = inferInputMode(model, media)
      const roles = model.mediaModes?.find((item) => item.id === mode)?.roles ?? model.roles
      for (const role of ROLES) {
        if (media.filter((item) => item.role === role).length > (roles[role] ?? 0))
          throw new HttpError(
            400,
            "The selected model cannot accept all references in this shot. Choose a compatible model or compose a shot reference image first.",
          )
      }
      const plane = {
        model: model.id,
        inputMode: inferInputMode(model, media),
        prompt: { text: args.prompt ?? "" },
        media: groupMedia(media),
        settings: { ...saved, ...(args.settings ?? {}) },
      }
      const rows: GenerationRow[] = []
      for (let i = 0; i < (args.count ?? 1); i++)
        rows.push(
          await submitGeneration(ctx.env, ctx.userId, {
            plane,
            projectId: args.folder_id ?? null,
            source: "mcp",
          }),
        )
      return {
        started: rows.map((row) => ({ id: row.id, model: row.model_label, status: row.status })),
        generations: rows.map((row) => formatGeneration(row)),
        next_step:
          "A live card in the chat shows the result when it is ready. Call check_generations with these ids only if you need the links yourself.",
        website: ctx.origin,
      }
    },
  }),

  defineTool<{ ids?: string[] }>({
    name: "check_generations",
    title: "Check generations",
    description:
      "Ask the providers about running generations and save any finished results. Without ids it checks every running generation. Returns status and result links.",
    inputSchema: s.object({ ids: s.ids("Generation ids from generate.") }),
    annotations: { openWorldHint: true, idempotentHint: true },
    async run(ctx, args) {
      const rows = await refreshGenerations(ctx.env, ctx.userId, args.ids)
      return {
        generations: rows.map((row) => formatGeneration(row)),
        still_running: rows.filter((r) => r.status === "running").length,
      }
    },
  }),

  defineTool<{ id: string }>({
    name: "cancel_generation",
    title: "Cancel generation",
    description: "Cancel a Higgsfield generation that is still queued. Vivix jobs cannot be cancelled.",
    inputSchema: s.object({ id: s.id("Generation id.") }, ["id"]),
    annotations: { openWorldHint: true },
    async run(ctx, args) {
      return formatGeneration(await cancelGeneration(ctx.env, ctx.userId, args.id))
    },
  }),

  defineTool<{
    folder_id?: string | null
    include_subfolders?: boolean
    status?: "running" | "completed" | "failed"
    type?: "image" | "video"
    model_id?: string
    search?: string
    in_trash?: boolean
    favorites_only?: boolean
    limit?: number
    offset?: number
  }>({
    name: "list_generations",
    title: "List generations",
    description:
      "List the user's generations, newest first, with filters. folder_id null means items not in any folder.",
    inputSchema: s.object({
      folder_id: s.nullableId("Only this folder; null = items outside every folder."),
      include_subfolders: s.bool("With folder_id, also include its subfolders."),
      status: s.enum("Only this status.", ["running", "completed", "failed"]),
      type: s.enum("Only images or only videos.", ["image", "video"]),
      model_id: s.string("Only this model."),
      search: s.string("Text to find in prompts.", { maxLength: 200 }),
      in_trash: s.bool("List Trash instead."),
      favorites_only: s.bool("Only favourites."),
      limit: s.int("Page size (default 20).", 1, 100),
      offset: s.int("Skip this many.", 0),
    }),
    annotations: { readOnlyHint: true },
    async run(ctx, args) {
      const { items, total } = await listGenerations(ctx.env, ctx.userId, {
        ...(args.folder_id !== undefined ? { folderId: args.folder_id } : {}),
        includeSubfolders: args.include_subfolders ?? false,
        ...(args.status ? { status: args.status } : {}),
        ...(args.type ? { surface: args.type } : {}),
        ...(args.model_id ? { modelId: args.model_id } : {}),
        ...(args.search ? { search: args.search } : {}),
        trashed: args.in_trash ?? false,
        favoritesOnly: args.favorites_only ?? false,
        limit: args.limit ?? 20,
        offset: args.offset ?? 0,
      })
      const names = await folderNames(ctx)
      return { total, items: items.map((row) => formatGeneration(row, names)) }
    },
  }),

  defineTool<{ id: string }>({
    name: "get_generation",
    title: "Get generation",
    description: "Full details of one generation: prompt, model, settings, folder and result links.",
    inputSchema: s.object({ id: s.id("Generation id.") }, ["id"]),
    annotations: { readOnlyHint: true },
    async run(ctx, args) {
      return formatGeneration(await getGeneration(ctx.env, ctx.userId, args.id), await folderNames(ctx))
    },
  }),

  defineTool<{ ids: string[]; folder_id: string | null }>({
    name: "move_generations",
    title: "Move generations",
    description: "File generations into a folder, or take them out of every folder with folder_id null.",
    inputSchema: s.object(
      { ids: s.ids("Generation ids."), folder_id: s.nullableId("Target folder; null = no folder.") },
      ["ids", "folder_id"],
    ),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      return { moved: await moveGenerations(ctx.env, ctx.userId, args.ids, args.folder_id) }
    },
  }),

  defineTool<{ ids: string[] }>({
    name: "trash_generations",
    title: "Move to Trash",
    description: "Move generations to Trash. They can be restored until deleted forever.",
    inputSchema: s.object({ ids: s.ids("Generation ids.") }, ["ids"]),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      return { moved_to_trash: await setGenerationsTrashed(ctx.env, ctx.userId, args.ids, true) }
    },
  }),

  defineTool<{ ids: string[] }>({
    name: "restore_generations",
    title: "Restore from Trash",
    description: "Take generations back out of Trash.",
    inputSchema: s.object({ ids: s.ids("Generation ids.") }, ["ids"]),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      return { restored: await setGenerationsTrashed(ctx.env, ctx.userId, args.ids, false) }
    },
  }),

  defineTool<{ ids: string[] }>({
    name: "delete_generations_forever",
    title: "Delete forever",
    description:
      "Permanently delete generations that are already in Trash. This cannot be undone; confirm with the user first.",
    inputSchema: s.object({ ids: s.ids("Generation ids (must be in Trash).") }, ["ids"]),
    annotations: { destructiveHint: true },
    async run(ctx, args) {
      return { deleted: await deleteGenerations(ctx.env, ctx.userId, args.ids) }
    },
  }),

  defineTool<{ id: string; result_index?: number; favorite: boolean }>({
    name: "set_favorite",
    title: "Set favourite",
    description: "Add a generation's result to favourites or remove it.",
    inputSchema: s.object(
      {
        id: s.id("Generation id."),
        result_index: s.int("Which result when it has several images (0 = first).", 0, 50),
        favorite: s.bool("true to add, false to remove."),
      },
      ["id", "favorite"],
    ),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      const row = await getGeneration(ctx.env, ctx.userId, args.id)
      const index = args.result_index ?? 0
      if (row.urls.length > 1 && index >= row.urls.length)
        throw new HttpError(400, `This generation has ${row.urls.length} results.`)
      const itemId = row.urls.length > 1 ? `${row.id}:${index}` : row.id
      const settings = await getSettings(ctx.env, ctx.userId)
      const rest = settings.favorites.filter((f) => f !== itemId)
      await saveSettings(ctx.env, ctx.userId, {
        favorites: args.favorite ? [itemId, ...rest] : rest,
      })
      return { id: row.id, favorite: args.favorite }
    },
  }),
]
