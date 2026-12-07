
import { useMemo, useState } from "react"
import type { ReactNode } from "react"
import {
  ArrowDownAZ,
  ChevronLeft,
  ChevronRight,
  Clock,
  Folder,
  FolderPlus,
  Heart,
  House,
  Images,
  KeyRound,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  FOLDER_COLORS,
  descendantIds,
  flattenTree,
  type ProjectDetails,
} from "@/lib/studio/projects"
import { cn } from "@/lib/utils"

import { folderDragProps, useFolderDrop } from "./folder-dnd"
import { IconTile } from "./icon-tile"
import type { MyProjectsProject } from "./my-projects"
import { FolderDialog, ProjectActions } from "./project-dialogs"

/**
 * StudioSidebar — two modes, like Higgsfield:
 *   • main: Home, My generations, My favorites, then Projects (top-level only)
 *     with New project and All projects.
 *   • inside a project: Back, the project, its Folders tree (All assets, Add
 *     folder, nested coloured folders) and the project's Trash.
 * Folders and generations can be dragged onto any folder row.
 */
export type StudioView =
  | { kind: "home" }
  | { kind: "all" }
  | { kind: "favorites" }
  | { kind: "projects" }
  | { kind: "project"; projectId: string }
  /** `projectId` scopes Trash to one project; absent = everything. */
  | { kind: "trash"; projectId?: string }

export interface StudioSidebarProps {
  title: string
  logo?: ReactNode
  view: StudioView
  onViewChange: (view: StudioView) => void
  /** Leave project mode. */
  onBack: () => void
  projects: MyProjectsProject[]
  favoriteCount: number
  /** Items in Trash, for one project or (undefined) everywhere. */
  trashCount: (projectId?: string) => number
  onCreateProject: (
    name: string,
    details: ProjectDetails,
    parentId?: string
  ) => void | Promise<void>
  onEditProject: (
    projectId: string,
    name: string,
    details: ProjectDetails
  ) => void | Promise<void>
  onDeleteProject: (projectId: string) => void | Promise<void>
  onMoveProject: (projectId: string, parentId: string | undefined) => void
  onMoveRun: (runId: string, projectId: string | undefined) => void
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
  keyStatus: { higgsfield: boolean; vivix: boolean; google: boolean }
  onOpenKey: () => void
}

/** Top-level projects listed before "All projects". */
const MAIN_LIMIT = 6

function keyLabel(status: StudioSidebarProps["keyStatus"]) {
  const saved = [
    status.higgsfield && "Higgsfield",
    status.vivix && "Vivix",
    status.google && "Google",
  ].filter(Boolean)
  if (saved.length > 1) return "API keys saved"
  return saved.length ? `${saved[0]} key saved` : "Connect API key"
}

function Row({
  selected,
  collapsed,
  start,
  title,
  meta,
  action,
  onClick,
  ariaLabel,
  className,
  muted,
}: {
  selected?: boolean
  collapsed: boolean
  start: ReactNode
  title: ReactNode
  meta?: ReactNode
  action?: ReactNode
  onClick?: () => void
  ariaLabel?: string
  className?: string
  /** Secondary row (New project, Add folder): dimmer text. */
  muted?: boolean
}) {
  const row = (
    <div
      className={cn(
        "group relative flex h-8 items-center gap-2.5 rounded-lg px-1.5 text-sm transition-colors",
        selected
          ? "bg-white/8 text-foreground"
          : muted
            ? "text-muted-foreground/80 hover:bg-white/5 hover:text-foreground"
            : "text-foreground/85 hover:bg-white/5 hover:text-foreground",
        collapsed && "justify-center px-0",
        className
      )}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        aria-current={selected ? "page" : undefined}
        className="absolute inset-0 z-[1] rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onClick={onClick}
      />
      <span className="pointer-events-none relative flex shrink-0 items-center">
        {start}
      </span>
      {!collapsed ? (
        <>
          <span className="pointer-events-none relative min-w-0 flex-1 truncate font-medium">
            {title}
          </span>
          {meta != null ? (
            <span
              className={cn(
                "pointer-events-none relative text-xs text-muted-foreground tabular-nums",
                action &&
                  "group-focus-within:hidden group-hover:hidden group-has-[[data-popup-open]]:hidden"
              )}
            >
              {meta}
            </span>
          ) : null}
          {action ? (
            <span className="relative z-[2] hidden items-center gap-0.5 group-focus-within:inline-flex group-hover:inline-flex has-[[data-popup-open]]:inline-flex">
              {action}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  )
  if (!collapsed || typeof title !== "string") return row
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="block" />}>{row}</TooltipTrigger>
      <TooltipContent side="right">{title}</TooltipContent>
    </Tooltip>
  )
}

function ProjectThumb({ project }: { project: MyProjectsProject }) {
  return (
    <span className="flex size-5 items-center justify-center overflow-hidden rounded-md bg-white/8 text-[10px] font-semibold text-muted-foreground">
      {project.cover ? (
        <img src={project.cover} alt="" className="size-full object-cover" />
      ) : (
        project.name.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}

export function FolderGlyph({
  color,
  className,
}: {
  color?: string
  className?: string
}) {
  const c = color ?? FOLDER_COLORS[0]
  return (
    <Folder
      aria-hidden
      className={cn("size-4", className)}
      style={{ color: c, fill: c }}
    />
  )
}

function CircleIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-5 items-center justify-center rounded-full border border-white/15 text-muted-foreground [&_svg]:size-3">
      {children}
    </span>
  )
}

const iconButton =
  "inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-white/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"

const dropHighlight =
  "data-[drop=true]:bg-primary/15 data-[drop=true]:ring-1 data-[drop=true]:ring-primary"

type Sort = "name" | "recent"

function SectionHeader({
  label,
  collapsed,
  sort,
  onSort,
  searching,
  onSearching,
  dropProps,
}: {
  label: string
  collapsed: boolean
  sort: Sort
  onSort: () => void
  searching: boolean
  onSearching: () => void
  dropProps?: Record<string, unknown>
}) {
  if (collapsed) return <div className="mx-2 my-1 h-px bg-white/8" />
  return (
    <div
      className={cn(
        "flex h-7 items-center justify-between rounded-md px-1.5",
        dropHighlight
      )}
      {...dropProps}
    >
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          aria-label={`Search ${label.toLowerCase()}`}
          aria-pressed={searching}
          className={iconButton}
          onClick={onSearching}
        >
          <Search className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label={
            sort === "name"
              ? "Sorted by name. Sort by recent"
              : "Sorted by recent. Sort by name"
          }
          title={sort === "name" ? "Sort: A–Z" : "Sort: Recent"}
          className={iconButton}
          onClick={onSort}
        >
          {sort === "name" ? (
            <ArrowDownAZ className="size-3.5" />
          ) : (
            <Clock className="size-3.5" />
          )}
        </button>
      </div>
    </div>
  )
}

function SearchField({
  value,
  onChange,
  onClose,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  onClose: () => void
  placeholder: string
}) {
  return (
    <div className="relative mb-1 px-1">
      <input
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 w-full rounded-md border border-white/10 bg-white/5 pr-7 pl-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          onClick={() => onChange("")}
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}

export function StudioSidebar(props: StudioSidebarProps) {
  const {
    title,
    logo,
    view,
    projects,
    collapsed,
    onCollapsedChange,
    keyStatus,
    onOpenKey,
  } = props
  const anyKey = keyStatus.higgsfield || keyStatus.vivix || keyStatus.google
  const allKeys =
    keyStatus.higgsfield && keyStatus.vivix && keyStatus.google

  const byId = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  )
  /** Project (top-level folder) that holds the open folder, if any. */
  const rootId = useMemo(() => {
    const id =
      view.kind === "project"
        ? view.projectId
        : view.kind === "trash"
          ? view.projectId
          : undefined
    let current = id ? byId.get(id) : undefined
    const seen = new Set<string>()
    while (current?.parentId && byId.has(current.parentId)) {
      if (seen.has(current.id)) break
      seen.add(current.id)
      current = byId.get(current.parentId)
    }
    return current?.id
  }, [byId, view])
  const root = rootId ? byId.get(rootId) : undefined

  return (
    <aside
      className={cn(
        "m-2.5 flex h-[calc(100dvh-20px)] shrink-0 flex-col rounded-xl border border-sidebar-border bg-sidebar p-2 text-sidebar-foreground transition-[width] duration-200",
        collapsed ? "w-14" : "w-60"
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 px-1 pb-2",
          collapsed && "flex-col"
        )}
      >
        {root ? (
          <button
            type="button"
            onClick={props.onBack}
            aria-label="Back"
            className={cn(
              "flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-sm font-medium text-foreground/90 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              collapsed && "flex-none justify-center"
            )}
          >
            <ChevronLeft className="size-4" />
            {!collapsed ? "Back" : null}
          </button>
        ) : (
          <>
            <span className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-primary text-[11px] font-bold text-primary-foreground">
              {logo ?? title.slice(0, 1).toUpperCase()}
            </span>
            {!collapsed ? (
              <span className="min-w-0 flex-1 text-sm leading-tight font-semibold">
                {title}
              </span>
            ) : null}
          </>
        )}
        <button
          type="button"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-white/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={() => onCollapsedChange(!collapsed)}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4" />
          ) : (
            <PanelLeftClose className="size-4" />
          )}
        </button>
      </div>

      {root ? (
        <ProjectNav {...props} root={root} byId={byId} />
      ) : (
        <MainNav {...props} byId={byId} />
      )}

      <div className="pt-2">
        <Row
          collapsed={collapsed}
          onClick={onOpenKey}
          ariaLabel={
            anyKey
              ? `Manage API keys (${keyLabel(keyStatus)})`
              : "Connect API key"
          }
          start={
            <span className="relative flex size-5 items-center justify-center rounded-md border border-white/10 bg-white/5 text-muted-foreground">
              <KeyRound className="size-3" />
              <span
                className={cn(
                  "absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2 ring-sidebar",
                  allKeys
                    ? "bg-primary"
                    : anyKey
                      ? "bg-amber-400"
                      : "bg-destructive"
                )}
                aria-hidden
              />
            </span>
          }
          title={keyLabel(keyStatus)}
        />
      </div>
    </aside>
  )
}

function useListControls() {
  const [sort, setSort] = useState<Sort>("name")
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState("")
  const compare =
    sort === "recent"
      ? (a: MyProjectsProject, b: MyProjectsProject) =>
          (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      : (a: MyProjectsProject, b: MyProjectsProject) =>
          a.name.localeCompare(b.name)
  return {
    sort,
    toggleSort: () => setSort((s) => (s === "name" ? "recent" : "name")),
    searching,
    toggleSearching: () => {
      setSearching((s) => !s)
      setQuery("")
    },
    query,
    setQuery,
    compare,
  }
}

/** Generations in a folder and everything nested under it. */
function useTotals(projects: MyProjectsProject[], byId: Map<string, MyProjectsProject>) {
  return useMemo(() => {
    const totals = new Map<string, number>()
    for (const p of projects)
      totals.set(
        p.id,
        [...descendantIds(projects, p.id)].reduce(
          (sum, id) => sum + (byId.get(id)?.generationCount ?? 0),
          0
        )
      )
    return totals
  }, [byId, projects])
}

/* ── Main mode ────────────────────────────────────────────────────────────── */

function MainNav({
  view,
  onViewChange,
  projects,
  favoriteCount,
  trashCount,
  onCreateProject,
  onMoveProject,
  onMoveRun,
  collapsed,
  byId,
}: StudioSidebarProps & { byId: Map<string, MyProjectsProject> }) {
  const list = useListControls()
  const { dropProps } = useFolderDrop({ onMoveProject, onMoveRun })
  const totals = useTotals(projects, byId)
  const [creating, setCreating] = useState(false)

  const top = useMemo(() => {
    const q = list.query.trim().toLowerCase()
    const roots = projects.filter((p) => !p.parentId || !byId.has(p.parentId))
    const matches = q
      ? roots.filter((p) => p.name.toLowerCase().includes(q))
      : roots
    return [...matches].sort(list.compare)
  }, [byId, list.compare, list.query, projects])
  const shown = list.query ? top : top.slice(0, MAIN_LIMIT)
  const trash = trashCount()

  return (
    <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <div className="flex flex-col gap-0.5">
        <Row
          collapsed={collapsed}
          selected={view.kind === "home"}
          onClick={() => onViewChange({ kind: "home" })}
          start={<IconTile as={House} gradient="blue" />}
          title="Home"
          ariaLabel="Home"
        />
        <Row
          collapsed={collapsed}
          selected={view.kind === "all"}
          onClick={() => onViewChange({ kind: "all" })}
          start={<IconTile as={Images} gradient="purple" />}
          title="My generations"
          ariaLabel="My generations"
        />
        <Row
          collapsed={collapsed}
          selected={view.kind === "favorites"}
          onClick={() => onViewChange({ kind: "favorites" })}
          start={<IconTile as={Heart} gradient="pink" />}
          title="My favorites"
          ariaLabel="My favorites"
          meta={favoriteCount > 0 ? favoriteCount : undefined}
        />
      </div>

      <div className="flex flex-col gap-0.5">
        <SectionHeader
          label="Projects"
          collapsed={collapsed}
          sort={list.sort}
          onSort={list.toggleSort}
          searching={list.searching}
          onSearching={list.toggleSearching}
          dropProps={dropProps(undefined)}
        />
        {list.searching && !collapsed ? (
          <SearchField
            value={list.query}
            onChange={list.setQuery}
            onClose={list.toggleSearching}
            placeholder="Search projects"
          />
        ) : null}
        <Row
          collapsed={collapsed}
          muted
          onClick={() => setCreating(true)}
          start={
            <CircleIcon>
              <Plus />
            </CircleIcon>
          }
          title="New project"
          ariaLabel="New project"
        />
        <FolderDialog
          open={creating}
          onOpenChange={setCreating}
          title="New project"
          placeholder="My project"
          onSubmit={(name, details) => onCreateProject(name, details)}
        />
        {shown.map((project) => (
          <div
            key={project.id}
            {...(collapsed ? {} : folderDragProps(project.id))}
            className={cn("rounded-lg", dropHighlight)}
            {...dropProps(project.id)}
          >
            <Row
              collapsed={collapsed}
              onClick={() =>
                onViewChange({ kind: "project", projectId: project.id })
              }
              ariaLabel={project.name}
              start={<ProjectThumb project={project} />}
              title={project.name}
              meta={totals.get(project.id)?.toLocaleString("en-US") || undefined}
            />
          </div>
        ))}
        {list.query && top.length === 0 && !collapsed ? (
          <p className="px-1.5 py-1 text-xs text-muted-foreground">
            No project matches “{list.query}”.
          </p>
        ) : null}
        <Row
          collapsed={collapsed}
          selected={view.kind === "projects"}
          onClick={() => onViewChange({ kind: "projects" })}
          start={
            <span className="flex size-5 items-center justify-center text-muted-foreground">
              <Layers className="size-4" />
            </span>
          }
          title="All projects"
          ariaLabel="All projects"
          meta={<ChevronRight className="size-4" />}
        />
      </div>

      {trash > 0 || view.kind === "trash" ? (
        <div className="mt-auto flex flex-col gap-0.5">
          <Row
            collapsed={collapsed}
            selected={view.kind === "trash"}
            onClick={() => onViewChange({ kind: "trash" })}
            start={
              <span className="flex size-5 items-center justify-center text-muted-foreground">
                <Trash2 className="size-4" />
              </span>
            }
            title="Trash"
            ariaLabel="Trash"
            meta={trash || undefined}
          />
        </div>
      ) : null}
    </nav>
  )
}

/* ── Project mode ─────────────────────────────────────────────────────────── */

function ProjectNav({
  view,
  onViewChange,
  projects,
  trashCount,
  onCreateProject,
  onEditProject,
  onDeleteProject,
  onMoveProject,
  onMoveRun,
  collapsed,
  root,
  byId,
}: StudioSidebarProps & {
  root: MyProjectsProject
  byId: Map<string, MyProjectsProject>
}) {
  const list = useListControls()
  const { dropProps } = useFolderDrop({ onMoveProject, onMoveRun })
  const totals = useTotals(projects, byId)
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [adding, setAdding] = useState(false)

  const inProject = useMemo(() => descendantIds(projects, root.id), [projects, root.id])
  const folders = useMemo(
    () =>
      projects
        .filter((p) => p.id !== root.id && inProject.has(p.id))
        // Direct children of the project are the tree's top level.
        .map((p) =>
          p.parentId === root.id ? { ...p, parentId: undefined } : p
        ),
    [inProject, projects, root.id]
  )
  const rows = useMemo(() => {
    const q = list.query.trim().toLowerCase()
    if (q)
      return folders
        .filter((f) => f.name.toLowerCase().includes(q))
        .sort(list.compare)
        .map((item) => ({ item, depth: 0, hasChildren: false }))
    return flattenTree(folders, closed, list.compare)
  }, [closed, folders, list.compare, list.query])

  const folderOptions = useMemo(
    () => projects.map(({ id, name, parentId }) => ({ id, name, parentId })),
    [projects]
  )
  const selectedId = view.kind === "project" ? view.projectId : undefined
  const trash = trashCount(root.id)
  const toggle = (id: string) =>
    setClosed((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <Row
        collapsed={collapsed}
        onClick={() => onViewChange({ kind: "project", projectId: root.id })}
        start={<ProjectThumb project={root} />}
        title={<span className="font-semibold">{root.name}</span>}
        ariaLabel={root.name}
        action={
          <ProjectActions
            projectName={root.name}
            noun="project"
            details={{ color: root.color, description: root.description }}
            onEdit={(name, details) => onEditProject(root.id, name, details)}
            onDelete={() => onDeleteProject(root.id)}
            onCreateChild={(name, details) =>
              onCreateProject(name, details, root.id)
            }
          />
        }
      />

      <div className="flex flex-col gap-0.5">
        <SectionHeader
          label="Folders"
          collapsed={collapsed}
          sort={list.sort}
          onSort={list.toggleSort}
          searching={list.searching}
          onSearching={list.toggleSearching}
        />
        {list.searching && !collapsed ? (
          <SearchField
            value={list.query}
            onChange={list.setQuery}
            onClose={list.toggleSearching}
            placeholder="Search folders"
          />
        ) : null}
        <div className={cn("rounded-lg", dropHighlight)} {...dropProps(root.id)}>
          <Row
            collapsed={collapsed}
            selected={selectedId === root.id}
            onClick={() => onViewChange({ kind: "project", projectId: root.id })}
            start={
              <span className="flex size-5 items-center justify-center text-muted-foreground">
                <Layers className="size-4" />
              </span>
            }
            title="All assets"
            ariaLabel="All assets"
            meta={totals.get(root.id)?.toLocaleString("en-US")}
          />
        </div>
        <Row
          collapsed={collapsed}
          muted
          onClick={() => setAdding(true)}
          start={
            <CircleIcon>
              <Plus />
            </CircleIcon>
          }
          title="Add folder"
          ariaLabel="Add folder"
        />
        <FolderDialog
          open={adding}
          onOpenChange={setAdding}
          onSubmit={(name, details) => onCreateProject(name, details, root.id)}
        />

        {rows.map(({ item: folder, depth, hasChildren }) => {
          const original = byId.get(folder.id) ?? folder
          const open = !closed.has(folder.id)
          return (
            <div
              key={folder.id}
              {...(collapsed ? {} : folderDragProps(folder.id))}
              className={cn("relative rounded-lg", dropHighlight)}
              style={collapsed ? undefined : { paddingLeft: depth * 14 }}
              {...dropProps(folder.id)}
            >
              <Row
                collapsed={collapsed}
                selected={selectedId === folder.id}
                onClick={() =>
                  onViewChange({ kind: "project", projectId: folder.id })
                }
                ariaLabel={folder.name}
                start={<FolderGlyph color={folder.color} />}
                title={folder.name}
                meta={(totals.get(folder.id) ?? 0) || undefined}
                action={
                  <>
                    {hasChildren ? (
                      <button
                        type="button"
                        aria-label={`${open ? "Collapse" : "Expand"} ${folder.name}`}
                        aria-expanded={open}
                        className={iconButton}
                        onClick={() => toggle(folder.id)}
                      >
                        <ChevronRight
                          className={cn(
                            "size-3.5 transition-transform",
                            open && "rotate-90"
                          )}
                        />
                      </button>
                    ) : null}
                    <FolderDialog
                      title={`New folder in “${folder.name}”`}
                      onSubmit={(name, details) =>
                        onCreateProject(name, details, folder.id)
                      }
                      trigger={
                        <button
                          type="button"
                          aria-label={`New folder in ${folder.name}`}
                          className={iconButton}
                        >
                          <FolderPlus className="size-3.5" />
                        </button>
                      }
                    />
                    <ProjectActions
                      projectName={folder.name}
                      details={{
                        color: folder.color,
                        description: folder.description,
                      }}
                      onEdit={(name, details) =>
                        onEditProject(folder.id, name, details)
                      }
                      onDelete={() => onDeleteProject(folder.id)}
                      move={{
                        folders: folderOptions,
                        currentParentId: original.parentId,
                        excludeIds: descendantIds(projects, folder.id),
                        onMove: (parentId) =>
                          onMoveProject(folder.id, parentId),
                      }}
                    />
                  </>
                }
              />
            </div>
          )
        })}
        {list.query && rows.length === 0 && !collapsed ? (
          <p className="px-1.5 py-1 text-xs text-muted-foreground">
            No folder matches “{list.query}”.
          </p>
        ) : null}
      </div>

      <div className="mt-auto flex flex-col gap-0.5">
        <Row
          collapsed={collapsed}
          selected={view.kind === "trash"}
          onClick={() => onViewChange({ kind: "trash", projectId: root.id })}
          start={
            <span className="flex size-5 items-center justify-center text-muted-foreground">
              <Trash2 className="size-4" />
            </span>
          }
          title="Trash"
          ariaLabel="Trash"
          meta={trash || undefined}
        />
      </div>
    </nav>
  )
}
