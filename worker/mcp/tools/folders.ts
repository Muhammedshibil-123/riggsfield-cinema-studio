import { adminDb, must } from "../../lib/db"
import {
  createFolder,
  deleteFolder,
  FOLDER_COLORS,
  folderPath,
  listFolders,
  moveFolder,
  updateFolder,
} from "../../services/library"
import { formatFolder } from "../format"
import { s } from "../schema"
import { defineTool } from "../types"

const colorField = s.string(
  `Folder colour as #rrggbb. Website swatches: ${FOLDER_COLORS.join(", ")}.`
)

export const folderTools = [
  defineTool<Record<string, never>>({
    name: "list_folders",
    title: "List folders",
    description:
      "Every project and folder with its full path, parent and how many generations it holds. A top-level folder is a project.",
    inputSchema: s.object({}),
    annotations: { readOnlyHint: true },
    async run(ctx) {
      const folders = await listFolders(ctx.env, ctx.userId)
      const rows = must(
        await adminDb(ctx.env)
          .from("generations")
          .select("project_id")
          .eq("user_id", ctx.userId)
          .is("trashed_at", null)
          .not("project_id", "is", null)
      ) as { project_id: string }[]
      const counts = new Map<string, number>()
      for (const row of rows) counts.set(row.project_id, (counts.get(row.project_id) ?? 0) + 1)
      return {
        count: folders.length,
        folders: folders
          .map((f) => ({
            ...formatFolder(f, folderPath(folders, f.id)),
            generations: counts.get(f.id) ?? 0,
            is_project: !f.parent_id,
          }))
          .sort((a, b) => (a.path ?? "").localeCompare(b.path ?? "")),
      }
    },
  }),

  defineTool<{ name: string; parent_id?: string; color?: string; description?: string }>({
    name: "create_folder",
    title: "Create folder",
    description:
      "Create a project (no parent_id) or a folder inside another folder. It appears on the website at once.",
    inputSchema: s.object(
      {
        name: s.string("Folder name.", { minLength: 1, maxLength: 200 }),
        parent_id: s.id("Put it inside this folder. Leave out for a new top-level project."),
        color: colorField,
        description: s.string("Optional description.", { maxLength: 2000 }),
      },
      ["name"]
    ),
    async run(ctx, args) {
      const folder = await createFolder(ctx.env, ctx.userId, {
        name: args.name,
        parentId: args.parent_id ?? null,
        color: args.color ?? null,
        description: args.description ?? null,
      })
      return formatFolder(folder)
    },
  }),

  defineTool<{ folder_id: string; name?: string; color?: string; description?: string }>({
    name: "update_folder",
    title: "Rename or edit folder",
    description: "Rename a folder or change its colour or description.",
    inputSchema: s.object(
      {
        folder_id: s.id("Folder id."),
        name: s.string("New name.", { minLength: 1, maxLength: 200 }),
        color: colorField,
        description: s.string("New description (empty text clears it).", { maxLength: 2000 }),
      },
      ["folder_id"]
    ),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      return formatFolder(
        await updateFolder(ctx.env, ctx.userId, args.folder_id, {
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(args.color !== undefined ? { color: args.color } : {}),
          ...(args.description !== undefined ? { description: args.description } : {}),
        })
      )
    },
  }),

  defineTool<{ folder_id: string; parent_id: string | null }>({
    name: "move_folder",
    title: "Move folder",
    description: "Move a folder inside another folder, or to the top level (parent_id null) to make it a project.",
    inputSchema: s.object(
      {
        folder_id: s.id("Folder to move."),
        parent_id: s.nullableId("New parent folder; null = top level."),
      },
      ["folder_id", "parent_id"]
    ),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      return formatFolder(await moveFolder(ctx.env, ctx.userId, args.folder_id, args.parent_id))
    },
  }),

  defineTool<{ folder_id: string }>({
    name: "delete_folder",
    title: "Delete folder",
    description:
      "Delete one folder. Nothing inside is lost: its subfolders and generations move up to its parent (or out of every folder). Confirm with the user first.",
    inputSchema: s.object({ folder_id: s.id("Folder id.") }, ["folder_id"]),
    annotations: { destructiveHint: true },
    async run(ctx, args) {
      await deleteFolder(ctx.env, ctx.userId, args.folder_id)
      return { deleted: args.folder_id }
    },
  }),
]
