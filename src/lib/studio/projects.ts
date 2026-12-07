import { create } from "zustand"

import type { ProjectRow } from "@shared/api"

import { supabase } from "@/lib/supabase"

import { check, reportWriteError } from "./sync-errors"

export interface Project {
  id: string
  name: string
  /** Containing folder; absent for a top-level project. */
  parentId?: string
  /** Folder colour (one of FOLDER_COLORS). */
  color?: string
  description?: string
  createdAt: number
  updatedAt: number
}

/** Swatches offered in the New folder dialog; the first is the default. */
export const FOLDER_COLORS = [
  "#d4f53c",
  "#38d4e0",
  "#d4d4d8",
  "#8b7cf6",
  "#b45cf0",
  "#f0479a",
  "#f5c542",
] as const

export type ProjectDetails = { color?: string; description?: string }

type ProjectsState = {
  projects: Project[]
  create: (name: string, parentId?: string, details?: ProjectDetails) => Project
  rename: (id: string, name: string) => void
  update: (id: string, details: ProjectDetails) => void
  /** Deletes one folder; its subfolders move up to its parent. */
  remove: (id: string) => void
  /** Moves a folder under `parentId` (undefined = top level). Refuses cycles. */
  move: (id: string, parentId: string | undefined) => boolean
  touch: (id: string) => void
}

export function rowToProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    ...(row.parent_id ? { parentId: row.parent_id } : {}),
    ...(row.color ? { color: row.color } : {}),
    ...(row.description ? { description: row.description } : {}),
    createdAt: Date.parse(row.created_at),
    updatedAt: Date.parse(row.updated_at),
  }
}

function withParent(project: Project, parentId: string | undefined): Project {
  const { parentId: _previous, ...rest } = project
  void _previous
  return parentId ? { ...rest, parentId } : rest
}

/** `id` and every folder nested under it. */
export function descendantIds(
  projects: readonly { id: string; parentId?: string }[],
  id: string
): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const p of projects)
      if (p.parentId && out.has(p.parentId) && !out.has(p.id)) {
        out.add(p.id)
        grew = true
      }
  }
  return out
}

type TreeNode = { id: string; name: string; parentId?: string }

/** Depth-first rows of a folder tree, siblings by name. Children of `collapsed`
    folders are skipped. Folders whose parent is missing render at the top level. */
export function flattenTree<T extends TreeNode>(
  items: readonly T[],
  collapsed: ReadonlySet<string> = new Set(),
  compare: (a: T, b: T) => number = (a, b) => a.name.localeCompare(b.name)
): { item: T; depth: number; hasChildren: boolean }[] {
  const ids = new Set(items.map((i) => i.id))
  const children = new Map<string | undefined, T[]>()
  for (const item of items) {
    const parent = item.parentId && ids.has(item.parentId) ? item.parentId : undefined
    children.set(parent, [...(children.get(parent) ?? []), item])
  }
  for (const list of children.values()) list.sort(compare)
  const rows: { item: T; depth: number; hasChildren: boolean }[] = []
  const walk = (parent: string | undefined, depth: number, seen: Set<string>) => {
    for (const item of children.get(parent) ?? []) {
      if (seen.has(item.id)) continue
      const kids = children.get(item.id) ?? []
      rows.push({ item, depth, hasChildren: kids.length > 0 })
      if (!collapsed.has(item.id)) walk(item.id, depth + 1, new Set([...seen, item.id]))
    }
  }
  walk(undefined, 0, new Set())
  return rows
}

/** Root-first chain of folders ending at `id`. */
export function folderPath(projects: Project[], id: string): Project[] {
  const byId = new Map(projects.map((p) => [p.id, p]))
  const path: Project[] = []
  let current = byId.get(id)
  while (current && !path.includes(current)) {
    path.unshift(current)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return path
}

const table = () => supabase().from("projects")
const now = () => new Date().toISOString()

/** Runs a database write after the screen already changed; on failure the
    user is told and everything is re-read. */
function write(op: () => PromiseLike<{ error: { message: string } | null }>, what: string) {
  void (async () => {
    try {
      check(await op())
    } catch (caught) {
      reportWriteError(caught, what)
    }
  })()
}

/** Folders and projects, saved in Supabase and kept live by sync.ts. */
export const useProjects = create<ProjectsState>()((set, get) => ({
  projects: [],
  create: (name, parentId, details = {}) => {
    const time = Date.now()
    const description = details.description?.trim()
    const project: Project = {
      id: crypto.randomUUID(),
      name: name.trim().slice(0, 200) || "Untitled",
      ...(parentId ? { parentId } : {}),
      ...(details.color ? { color: details.color } : {}),
      ...(description ? { description } : {}),
      createdAt: time,
      updatedAt: time,
    }
    set({ projects: [project, ...get().projects] })
    write(
      () =>
        table().insert({
          id: project.id,
          name: project.name,
          parent_id: project.parentId ?? null,
          color: project.color ?? null,
          description: project.description ?? null,
        }),
      "Could not create the folder"
    )
    return project
  },
  update: (id, details) => {
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, ...details, updatedAt: Date.now() } : p)),
    }))
    const patch: Record<string, unknown> = { updated_at: now() }
    if ("color" in details) patch.color = details.color ?? null
    if ("description" in details) patch.description = details.description?.trim() || null
    write(() => table().update(patch).eq("id", id), "Could not save the folder")
  },
  rename: (id, name) => {
    const clean = name.trim().slice(0, 200)
    if (!clean) return
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, name: clean, updatedAt: Date.now() } : p)),
    }))
    write(() => table().update({ name: clean, updated_at: now() }).eq("id", id), "Could not rename the folder")
  },
  remove: (id) => {
    const target = get().projects.find((p) => p.id === id)
    const parentId = target?.parentId
    set((state) => ({
      projects: state.projects.flatMap((p) => {
        if (p.id === id) return []
        if (p.parentId !== id) return [p]
        return [withParent(p, parentId)]
      }),
    }))
    // Subfolders move up first; the database would otherwise make them top-level.
    write(async () => {
      const moved = await table()
        .update({ parent_id: parentId ?? null, updated_at: now() })
        .eq("parent_id", id)
      if (moved.error) return moved
      return table().delete().eq("id", id)
    }, "Could not delete the folder")
  },
  move: (id, parentId) => {
    const { projects } = get()
    if (parentId && descendantIds(projects, id).has(parentId)) return false
    set({
      projects: projects.map((p) => (p.id === id ? withParent({ ...p, updatedAt: Date.now() }, parentId) : p)),
    })
    write(
      () => table().update({ parent_id: parentId ?? null, updated_at: now() }).eq("id", id),
      "Could not move the folder"
    )
    return true
  },
  touch: (id) => {
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, updatedAt: Date.now() } : p)),
    }))
    write(() => table().update({ updated_at: now() }).eq("id", id), "Could not save the folder")
  },
}))
