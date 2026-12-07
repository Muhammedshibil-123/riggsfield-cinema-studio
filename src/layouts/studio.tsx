import { Dialog as NavigationDialog } from "@base-ui/react/dialog"
import { APP_NAME } from "@shared/branding"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { ComponentProps, ReactNode } from "react"
import {
  FolderInput,
  Heart,
  Loader2,
  Menu,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react"

import { AppSettingsButton } from "@/components/studio/app-settings"
import {
  applyFilters,
  DEFAULT_FILTERS,
  FilterMenu,
  isFiltering,
  toolbarButton,
  ViewMenu,
  type FeedFilterState,
} from "@/components/studio/feed-filters"
import { FolderPickerDialog } from "@/components/studio/project-dialogs"
import { StudioPromptBox } from "@/components/studio/studio-prompt-box"
import {
  ExamplePresets,
  TEMPLATES,
  type TemplateItem,
} from "@/components/studio/template-picker"
import { HeroComposition } from "@/components/studio/hero-composition"
import {
  getKeyStatus,
  KeyDialog,
  type KeyStatus,
} from "@/components/studio/key-dialog"
import {
  MyProjects,
  type MyProjectsProject,
} from "@/components/studio/my-projects"
import { StudioSidebar, type StudioView } from "@/components/studio/sidebar"
import { toast, Toaster } from "@/components/studio/toaster"
import { UserGenerations } from "@/components/studio/user-generations"
import type { GalleryItem } from "@/components/studio/gallery/gallery-types"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { MODELS, getModel, parseSettings } from "@shared/catalog"
import type {
  GenerationPlane,
  MediaItem,
  MediaRole,
  Surface,
} from "@shared/catalog"
import {
  changeImageRole,
  groupMedia,
  inferInputMode,
  inputRoles,
  mergeMedia,
  mergeReferences,
} from "@shared/catalog/media-inputs"
import { estimateCost } from "@shared/catalog/pricing"
import { toPlatform } from "@shared/catalog/to-platform"
import { useActive } from "@/lib/studio/active"
import { useSettings } from "@/lib/studio/model-settings"
import { useFavorites } from "@/lib/studio/favorites"
import {
  dayLabel,
  runToGalleryItems,
  runToLibraryItems,
  uploadToGalleryItem,
} from "@/lib/studio/gallery-items"
import { formatMoney, usePreferences } from "@/lib/studio/preferences"
import {
  descendantIds,
  folderPath,
  useProjects,
  type ProjectDetails,
} from "@/lib/studio/projects"
import {
  uploadAsset,
  useUploads,
  type AssetSelection,
} from "@/lib/studio/uploads"
import { useRuns } from "@/lib/studio/use-runs"
import { cn } from "@/lib/utils"

/**
 * StudioTemplate — the full creative workspace: the two-mode sidebar (main /
 * inside a project), hero, the floating prompt dock, My projects, and the
 * edge-to-edge generations feed with Filter / View menus. Generation goes
 * through the model catalog and the platform server actions; history and
 * projects live in the browser.
 */

// PLACEHOLDER ASSETS — replaced by the app's real outputs as soon as there are three.
const HERO_FALLBACKS = [
  "/presets/placeholder-2.svg",
  "/presets/placeholder-1.svg",
  "/presets/placeholder-3.svg",
] as const

const HERO_GLOW =
  "radial-gradient(60% 80% at 50% 0%, rgba(160,164,170,0.14) 0%, rgba(160,164,170,0.05) 42%, transparent 72%)"
const HERO_DOTS = "radial-gradient(rgba(255,255,255,0.2) 1px, transparent 1px)"
const HERO_DOTS_MASK =
  "radial-gradient(55% 70% at 50% 0%, #000 0%, rgba(0,0,0,0.35) 45%, transparent 75%)"

/** Project cards on Home before "My projects ›" leads to the rest. */
const HOME_PROJECTS = 5

type DockProps = Omit<
  ComponentProps<typeof StudioPromptBox>,
  "className" | "skin"
>

function heroImages(items: GalleryItem[]): readonly [string, string, string] {
  const ready = items
    .filter((i) => i.status === "ready" && i.src !== "")
    .slice(0, 3)
    .map((i) => i.src)
  return [
    ready[0] ?? HERO_FALLBACKS[0],
    ready[1] ?? HERO_FALLBACKS[1],
    ready[2] ?? HERO_FALLBACKS[2],
  ]
}

type ProjectCallbacks = {
  onCreateProject: (name: string, details: ProjectDetails) => void
  onOpenProject: (project: MyProjectsProject) => void
}

function HomeState({
  title,
  items,
  projects,
  dock,
  onCreateProject,
  onOpenProject,
  onOpenAllProjects,
  onUseTemplate,
}: {
  title: string
  items: GalleryItem[]
  projects: MyProjectsProject[]
  dock: DockProps
  onOpenAllProjects: () => void
  onUseTemplate: (template: TemplateItem) => void
} & ProjectCallbacks) {
  const promptRef = useRef<HTMLDivElement>(null)
  const images = useMemo(() => heroImages(items), [items])

  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[600px]"
        style={{
          backgroundImage: HERO_DOTS,
          backgroundSize: "14px 14px",
          maskImage: HERO_DOTS_MASK,
          WebkitMaskImage: HERO_DOTS_MASK,
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[600px]"
        style={{ backgroundImage: HERO_GLOW }}
      />

      <div className="relative flex w-full min-w-0 flex-col items-center gap-6 px-3 py-5 sm:gap-12 sm:px-6 sm:py-16">
        <div
          ref={promptRef}
          className="flex w-full min-w-0 flex-col items-center gap-8"
        >
          <div className="flex w-full min-w-0 flex-col items-center gap-3 sm:gap-5">
            <HeroComposition images={images} alt={`Recent ${APP_NAME} outputs`} />
            <h1 className="w-full max-w-[640px] text-balance break-words px-1 text-center text-[clamp(1.25rem,5.5vw,1.5rem)] font-bold uppercase sm:text-q-accent-lg-bold">
              {title}
            </h1>
          </div>
          <StudioPromptBox {...dock} className="w-full min-w-0 max-w-[1000px]" />
        </div>

        <MyProjects
          className="max-w-[1000px]"
          projects={projects}
          limit={HOME_PROJECTS}
          onOpenAll={onOpenAllProjects}
          onCreateProject={onCreateProject}
          onOpenProject={onOpenProject}
        />

        <section className="flex w-full max-w-[1000px] flex-col gap-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Sparkles className="size-4 text-muted-foreground" /> Explore
          </h2>
          <ExamplePresets
            items={TEMPLATES}
            onUse={(t) => {
              onUseTemplate(t)
              promptRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              })
            }}
            className="w-full"
          />
        </section>
      </div>
    </div>
  )
}

function ProjectsPage({
  projects,
  onCreateProject,
  onOpenProject,
}: { projects: MyProjectsProject[] } & ProjectCallbacks) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-4 pb-16 sm:px-6 sm:pt-6">
      <MyProjects
        title="All projects"
        projects={projects}
        onCreateProject={onCreateProject}
        onOpenProject={onOpenProject}
      />
    </div>
  )
}

const subscribeNothing = () => () => {}

/**
 * The feed with its floating dock. Scrolling down folds the dock into a slim
 * prompt pill (like Higgsfield); clicking the pill or scrolling back to the
 * top opens it again.
 */
function FeedState({
  dock,
  feed,
}: {
  dock: DockProps
  feed: ComponentProps<typeof UserGenerations>
}) {
  const dockRef = useRef<HTMLDivElement>(null)
  const [dockHeight, setDockHeight] = useState(180)
  const [folded, setFolded] = useState(false)
  useEffect(() => {
    const node = dockRef.current
    if (!node) return
    const observer = new ResizeObserver(() =>
      setDockHeight(node.getBoundingClientRect().height)
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const busy = dock.generating || dock.submitting

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      onScrollCapture={(event) => {
        const target = event.target as HTMLElement
        if (dockRef.current?.contains(target)) return
        const focusedInDock = dockRef.current?.contains(document.activeElement)
        if (target.scrollTop < 24) setFolded(false)
        else if (!focusedInDock) setFolded(true)
      }}
    >
      <div
        className="flex min-h-0 flex-1 flex-col px-4 pt-3"
        style={{ paddingBottom: folded ? 72 : dockHeight + 24 }}
      >
        <UserGenerations {...feed} />
      </div>
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-2 pt-12 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-24 sm:pb-4"
        style={{
          backgroundImage:
            "linear-gradient(to bottom, transparent 0%, var(--background) 100%)",
        }}
      >
        {folded ? (
          <button
            type="button"
            onClick={() => setFolded(false)}
            className="pointer-events-auto flex h-12 w-full max-w-[560px] animate-in items-center gap-3 rounded-2xl border border-white/10 bg-sidebar/90 pr-1.5 pl-4 text-left text-sm text-muted-foreground shadow-2xl backdrop-blur-xl duration-200 fade-in-0 slide-in-from-bottom-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="min-w-0 flex-1 truncate">
              {dock.prompt.trim() || "Describe the scene you imagine…"}
            </span>
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
            </span>
          </button>
        ) : null}
        {/* Stays mounted while folded so the prompt state and size observer survive. */}
        <div
          ref={dockRef}
          className={cn("w-full max-w-[1000px]", folded && "hidden")}
        >
          <StudioPromptBox
            {...dock}
            skin="glass"
            className="pointer-events-auto w-full"
          />
        </div>
      </div>
    </div>
  )
}

/** Bulk actions for the selected tiles, shown above the feed. */
function SelectionBar({
  count,
  inTrash,
  onClear,
  onFavorite,
  onMove,
  onTrash,
  onRestore,
  onDeleteForever,
}: {
  count: number
  inTrash: boolean
  onClear: () => void
  onFavorite: () => void
  onMove: () => void
  onTrash: () => void
  onRestore: () => void
  onDeleteForever: () => void
}) {
  return (
    <div className="flex shrink-0 animate-in flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-sidebar px-2 py-1.5 duration-150 fade-in-0">
      <button
        type="button"
        aria-label="Clear selection"
        className={toolbarButton}
        onClick={onClear}
      >
        <X className="size-4" />
      </button>
      <span className="mr-2 text-sm font-medium">{count} selected</span>
      {inTrash ? (
        <>
          <button type="button" className={toolbarButton} onClick={onRestore}>
            <RotateCcw className="size-4" /> Restore
          </button>
          <button
            type="button"
            className={cn(toolbarButton, "text-destructive hover:text-destructive")}
            onClick={onDeleteForever}
          >
            <Trash2 className="size-4" /> Delete forever
          </button>
        </>
      ) : (
        <>
          <button type="button" className={toolbarButton} onClick={onFavorite}>
            <Heart className="size-4" /> Favorite
          </button>
          <button type="button" className={toolbarButton} onClick={onMove}>
            <FolderInput className="size-4" /> Move to
          </button>
          <button type="button" className={toolbarButton} onClick={onTrash}>
            <Trash2 className="size-4" /> Move to trash
          </button>
        </>
      )}
    </div>
  )
}

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  body: string
  confirmLabel: string
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xs">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p className="text-q-body-sm-regular text-q-text-secondary">{body}</p>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const COMPACT_LAYOUT = "(max-width: 1023.98px)"

function isCompactLayout() {
  return window.matchMedia(COMPACT_LAYOUT).matches
}

function subscribeToCompactLayout(onChange: () => void) {
  const query = window.matchMedia(COMPACT_LAYOUT)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

export interface StudioTemplateProps {
  /** Product name in the sidebar header. */
  title?: string
  /** Hero headline above the dock. */
  headline?: string
}

type MainView = Exclude<StudioView, { kind: "project" } | { kind: "trash" }>

export function StudioTemplate({
  title = APP_NAME,
  headline = "Turn any idea into images and video",
}: StudioTemplateProps) {
  const [view, setView] = useState<StudioView>({ kind: "home" })
  /** Where "Back" returns to from inside a project. */
  const [mainView, setMainView] = useState<MainView>({ kind: "all" })
  const [collapsed, setCollapsed] = useState(false)
  const [navigationOpen, setNavigationOpen] = useState(false)
  const compact = useSyncExternalStore(subscribeToCompactLayout, isCompactLayout)
  const [prompt, setPrompt] = useState("")
  const [media, setMedia] = useState<MediaItem[]>([])
  const [keyOpen, setKeyOpen] = useState(false)
  const [keyStatus, setKeyStatus] = useState<KeyStatus>({
    higgsfield: false,
    vivix: false,
    google: false,
  })
  const [canceling, setCanceling] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [count, setCount] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [filters, setFilters] = useState<FeedFilterState>(DEFAULT_FILTERS)
  /** Items the Move dialog acts on (one tile or the selection). */
  const [moving, setMoving] = useState<GalleryItem[] | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [confirm, setConfirm] = useState<"empty" | "delete" | null>(null)
  const [uploading, setUploading] = useState(0)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const favoriteIds = useFavorites((s) => s.ids)
  const toggleFavorite = useFavorites((s) => s.toggle)
  const currency = usePreferences((s) => s.currency)
  const inrPerUsd = usePreferences((s) => s.inrPerUsd)
  const feedView = usePreferences((s) => s.feedView)
  const setFeedView = usePreferences((s) => s.setFeedView)
  // Persisted preferences differ from the server render; use them after mount.
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  )

  const surface = useActive((s) => s.surface)
  const modelId = useActive((s) => s.model)
  const setActiveModel = useActive((s) => s.setModel)
  const settingsByModel = useSettings((s) => s.byModel)
  const setSetting = useSettings((s) => s.set)
  const projectsStore = useProjects()
  const uploads = useUploads((s) => s.items)
  const uploadsStore = useUploads()
  const runs = useRuns()

  const surfaces = useMemo(
    () =>
      (["video", "image"] as Surface[]).filter((s) =>
        MODELS.some((m) => m.surface === s)
      ),
    []
  )
  const models = useMemo(
    () => MODELS.filter((m) => m.surface === surface),
    [surface]
  )
  const model = useMemo(() => {
    try {
      return getModel(modelId)
    } catch {
      return models[0] ?? MODELS[0]!
    }
  }, [modelId, models])
  const settings = useMemo(
    () => settingsByModel[model.id] ?? {},
    [settingsByModel, model.id]
  )
  const inputMode = inferInputMode(model, media)
  const prepared = useMemo(() => {
    try {
      const plane: GenerationPlane = {
        model: model.id,
        inputMode,
        prompt: { text: prompt.trim() },
        media: groupMedia(media),
        settings: parseSettings(model, settings),
      }
      toPlatform(plane)
      return { plane, error: null }
    } catch (caught) {
      return {
        plane: null,
        error: caught instanceof Error ? caught.message : String(caught),
      }
    }
  }, [inputMode, media, model, prompt, settings])

  useEffect(() => {
    const refresh = () =>
      void getKeyStatus()
        .then((res) => setKeyStatus(res.status))
        .catch(() => {})
    refresh()
    window.addEventListener("focus", refresh)
    return () => window.removeEventListener("focus", refresh)
  }, [])
  const keyConfigured = keyStatus[model.provider ?? "higgsfield"]

  /** Every generation and project upload, Trash included. */
  const everything = useMemo(
    () => [
      ...runs.records.flatMap(runToGalleryItems),
      ...uploads.filter((u) => u.projectId).map(uploadToGalleryItem),
    ],
    [runs.records, uploads]
  )
  const galleryItems = useMemo(
    () => everything.filter((i) => !i.trashed && i.source !== "upload"),
    [everything]
  )
  const libraryItems = useMemo(
    () => [...uploads, ...runs.records.flatMap(runToLibraryItems)],
    [runs.records, uploads]
  )
  const byProject = useMemo(() => {
    const map = new Map<string, GalleryItem[]>()
    for (const item of everything) {
      if (!item.projectId || item.trashed) continue
      map.set(item.projectId, [...(map.get(item.projectId) ?? []), item])
    }
    return map
  }, [everything])
  const projects = useMemo<MyProjectsProject[]>(
    () =>
      projectsStore.projects.map((p) => {
        const items = byProject.get(p.id) ?? []
        const previews: string[] = []
        for (const id of descendantIds(projectsStore.projects, p.id)) {
          for (const i of byProject.get(id) ?? []) {
            if (previews.length >= 3) break
            if (i.status === "ready" && i.src !== "") previews.push(i.src)
          }
        }
        return {
          id: p.id,
          name: p.name,
          ...(p.parentId ? { parentId: p.parentId } : {}),
          ...(p.color ? { color: p.color } : {}),
          ...(p.description ? { description: p.description } : {}),
          folderCount: projectsStore.projects.filter(
            (c) => c.parentId === p.id
          ).length,
          generationCount: new Set(items.map((i) => i.runId)).size,
          updatedAt: p.updatedAt,
          previews,
          ...(previews[0] ? { cover: previews[0] } : {}),
        }
      }),
    [byProject, projectsStore.projects]
  )
  const topProjects = useMemo(
    () =>
      projects
        .filter((p) => !p.parentId)
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)),
    [projects]
  )
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds])
  const scopeIds = useMemo(
    () =>
      (view.kind === "project" || view.kind === "trash") && view.projectId
        ? descendantIds(projectsStore.projects, view.projectId)
        : null,
    [projectsStore.projects, view]
  )
  const selectedProject =
    view.kind === "project"
      ? projects.find((p) => p.id === view.projectId)
      : undefined

  const trashCount = useCallback(
    (projectId?: string) => {
      const ids = projectId
        ? descendantIds(projectsStore.projects, projectId)
        : null
      return everything.filter(
        (i) => i.trashed && (!ids || (i.projectId && ids.has(i.projectId)))
      ).length
    },
    [everything, projectsStore.projects]
  )

  const baseItems = useMemo(() => {
    if (view.kind === "trash")
      return everything.filter(
        (i) =>
          i.trashed && (!scopeIds || (i.projectId && scopeIds.has(i.projectId)))
      )
    if (view.kind === "favorites")
      return galleryItems.filter((item) => favoriteSet.has(item.id))
    if (view.kind === "project")
      return everything.filter(
        (i) => !i.trashed && i.projectId && scopeIds?.has(i.projectId)
      )
    return galleryItems
  }, [everything, favoriteSet, galleryItems, scopeIds, view.kind])

  const visibleItems = useMemo(() => {
    const filtered = applyFilters(baseItems, filters, favoriteSet)
    const square = mounted && feedView.layout === "square"
    return filtered.map((item) => {
      const day = dayLabel(item.createdAt)
      return {
        ...item,
        ...(square ? { width: 1, height: 1 } : {}),
        groupId: day,
        groupLabel: day,
      }
    })
  }, [baseItems, favoriteSet, feedView, filters, mounted])
  const feedModels = useMemo(
    () => [...new Set(baseItems.map((i) => i.modelLabel))].sort(),
    [baseItems]
  )
  const folderOptions = useMemo(
    () => projects.map(({ id, name, parentId }) => ({ id, name, parentId })),
    [projects]
  )
  const cost = useMemo(() => {
    if (!mounted) return undefined
    const estimate = estimateCost(model, settings, count)
    if (!estimate) return "—"
    const money = formatMoney(estimate.usd, currency, inrPerUsd)
    if (estimate.perSecond) return `${money}/s`
    return estimate.exact ? money : `from ${money}`
  }, [count, currency, inrPerUsd, model, mounted, settings])

  const changeView = useCallback((next: StudioView) => {
    setNavigationOpen(false)
    setView(next)
    if (next.kind !== "project" && next.kind !== "trash") setMainView(next)
    else if (next.kind === "trash" && !next.projectId) setMainView({ kind: "all" })
    setSelected(new Set())
    setFilters((current) => ({ ...DEFAULT_FILTERS, sort: current.sort }))
  }, [])

  const createProject = (
    name: string,
    details: ProjectDetails,
    parentId?: string
  ) => {
    const project = projectsStore.create(name, parentId, details)
    toast(parentId ? "Folder created." : "Project created.")
    // A new project opens; a new folder keeps you where you are.
    if (!parentId) changeView({ kind: "project", projectId: project.id })
  }

  const isUpload = (id: string) => uploads.some((u) => u.id === id)

  /** Files a generation or upload into a folder (undefined = no folder). */
  const moveRun = (runId: string, projectId: string | undefined) => {
    if (isUpload(runId)) uploadsStore.move([runId], projectId)
    else runs.move([runId], projectId)
    if (projectId) projectsStore.touch(projectId)
  }

  const moveItems = (items: GalleryItem[], projectId: string | undefined) => {
    const ids = [...new Set(items.map((i) => i.runId))]
    uploadsStore.move(ids.filter(isUpload), projectId)
    runs.move(ids.filter((id) => !isUpload(id)), projectId)
    if (projectId) projectsStore.touch(projectId)
    const target = projects.find((p) => p.id === projectId)
    toast(
      `${ids.length === 1 ? "Moved" : `Moved ${ids.length} items`} to ${target?.name ?? "My generations"}.`
    )
  }

  const setTrashed = (items: GalleryItem[], trashed: boolean) => {
    const ids = [...new Set(items.map((i) => i.runId))]
    uploadsStore.setTrashed(ids.filter(isUpload), trashed)
    runs.setTrashed(ids.filter((id) => !isUpload(id)), trashed)
    setSelected(new Set())
    toast(
      trashed
        ? `Moved ${ids.length === 1 ? "1 item" : `${ids.length} items`} to Trash.`
        : `Restored ${ids.length === 1 ? "1 item" : `${ids.length} items`}.`
    )
  }

  const deleteForever = (items: GalleryItem[]) => {
    const ids = [...new Set(items.map((i) => i.runId))]
    uploadsStore.remove(ids.filter(isUpload))
    runs.remove(ids.filter((id) => !isUpload(id)))
    setSelected(new Set())
  }

  const moveProject = (id: string, parentId: string | undefined) => {
    if (projectsStore.move(id, parentId)) setLocalError(null)
    else setLocalError("A folder cannot be moved inside itself.")
  }

  const deleteProject = (id: string) => {
    const target = projectsStore.projects.find((p) => p.id === id)
    runs.move(
      runs.records.filter((r) => r.projectId === id).map((r) => r.id),
      target?.parentId
    )
    uploadsStore.move(
      uploads.filter((u) => u.projectId === id).map((u) => u.id),
      target?.parentId
    )
    projectsStore.remove(id)
    toast(target?.parentId ? "Folder deleted." : "Project deleted.")
    if (
      (view.kind === "project" || view.kind === "trash") &&
      view.projectId &&
      descendantIds(projectsStore.projects, id).has(view.projectId)
    )
      changeView(
        target?.parentId
          ? { kind: "project", projectId: target.parentId }
          : mainView
      )
  }

  const editProject = (id: string, name: string, details: ProjectDetails) => {
    projectsStore.rename(id, name)
    projectsStore.update(id, details)
  }

  const generating = runs.running.length > 0
  const canGenerate =
    prepared.plane !== null && (prompt.trim().length > 0 || media.length > 0)
  const missingRequiredInput =
    model.requiredRoles?.some(
      (role) => !media.some((item) => item.role === role)
    ) ||
    (model.requirePrompt && !prompt.trim())

  const handleGenerate = useCallback(() => {
    if (!canGenerate || submitting || !prepared.plane) return
    setLocalError(null)
    if (!keyConfigured) {
      setKeyOpen(true)
      return
    }
    const projectId = view.kind === "project" ? view.projectId : undefined
    const plane = prepared.plane
    setSubmitting(true)
    void Promise.all(
      Array.from({ length: count }, () => runs.submit(plane, projectId))
    )
      .then((records) => {
        if (!records.some(Boolean)) return
        if (view.kind !== "all" && view.kind !== "project")
          changeView({ kind: "all" })
        if (projectId) projectsStore.touch(projectId)
      })
      .finally(() => setSubmitting(false))
  }, [
    canGenerate,
    changeView,
    count,
    keyConfigured,
    prepared.plane,
    projectsStore,
    runs,
    submitting,
    view,
  ])

  const handleCancel = useCallback(() => {
    if (!generating || canceling) return
    setCanceling(true)
    void Promise.all(runs.running.map((r) => runs.cancel(r.id))).finally(() =>
      setCanceling(false)
    )
  }, [canceling, generating, runs])

  const handleUseTemplate = (t: TemplateItem) => {
    setPrompt(t.prompt)
    if (t.modelId && MODELS.some((m) => m.id === t.modelId)) {
      const target = getModel(t.modelId)
      setActiveModel(target.id)
      if (t.settings) setSetting(target.id, t.settings)
    } else if (t.kind !== surface && surfaces.includes(t.kind)) {
      changeSurface(t.kind)
    }
  }

  // setModel derives the surface from the model, so switching surface = picking its first model.
  const changeSurface = (next: Surface) => {
    const first = MODELS.find((m) => m.surface === next)
    if (first) setActiveModel(first.id)
  }

  const addMedia = (role: MediaRole | "auto", selection: AssetSelection[]) => {
    const picked = selection.map((item) => ({
      id: item.id,
      url: item.src,
      kind: item.kind,
      name: item.name,
    }))
    const roles = inputRoles(model, inputMode)
    const next =
      role === "auto"
        ? mergeReferences(media, picked, roles)
        : mergeMedia(
            media,
            role,
            picked.map((item) => ({ ...item, role })),
            roles[role] ?? 0
          )
    setLocalError(null)
    setMedia(next)
  }

  /** Puts a past run's prompt, model and settings back into the dock. */
  const recreate = (item: GalleryItem) => {
    const run = runs.records.find((r) => r.id === item.runId)
    if (!run) return
    setPrompt(run.prompt)
    if (MODELS.some((m) => m.id === run.modelId)) {
      setActiveModel(run.modelId)
      setSetting(run.modelId, run.settings)
    }
    setLocalError(null)
    toast("Prompt and settings loaded.")
  }

  const referenceItem = (item: GalleryItem) => {
    const src = item.kind === "video" ? item.videoSrc : item.src
    if (!src) return toast("This result has no usable media link.", "error")
    const roles = inputRoles(model, inputMode)
    const slot = item.kind === "image" && !roles.reference && roles.start ? "start"
      : item.kind === "video" && !roles.video && roles.source ? "source" : "auto"
    try {
      addMedia(slot, [{ id: src, src, kind: item.kind, name: item.alt }])
      toast("Added to prompt references.")
    } catch (error) {
      toast(error instanceof Error ? error.message : "Cannot attach this result.", "error")
    }
  }

  const handleUpload = async (files: FileList | null) => {
    if (!files || view.kind !== "project") return
    const projectId = view.projectId
    const list = Array.from(files)
    setUploading((n) => n + list.length)
    let done = 0
    for (const file of list) {
      try {
        await uploadAsset(file, projectId)
        done++
      } catch (caught) {
        toast(
          caught instanceof Error ? caught.message : `Could not upload ${file.name}.`,
          "error"
        )
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (done) {
      projectsStore.touch(projectId)
      toast(done === 1 ? "File uploaded." : `${done} files uploaded.`)
    }
  }

  const dock: DockProps = {
    surfaces,
    surface,
    onSurfaceChange: changeSurface,
    models,
    model,
    onModelChange: (id) => {
      setLocalError(null)
      setActiveModel(id)
    },
    settings,
    onSettingChange: (key, value) => setSetting(model.id, { [key]: value }),
    inputMode,
    media,
    onMediaAdd: addMedia,
    onMediaRemove: (id) => {
      setLocalError(null)
      setMedia((current) => current.filter((item) => item.id !== id))
    },
    onMediaRoleChange: (id, role) => {
      try {
        setMedia(changeImageRole(model, media, id, role))
        setLocalError(null)
      } catch (caught) {
        setLocalError(
          caught instanceof Error
            ? caught.message
            : "Could not change the image role."
        )
      }
    },
    library: { items: libraryItems, onUpload: (file) => uploadAsset(file) },
    prompt,
    onPromptChange: setPrompt,
    cost,
    count,
    onCountChange: setCount,
    onGenerate: handleGenerate,
    onCancel: handleCancel,
    generating,
    runningCount: runs.running.length,
    submitting,
    canceling,
    generateDisabled: !canGenerate,
    disabledReason: prepared.error ?? undefined,
    error:
      localError ??
      runs.error ??
      (!missingRequiredInput && media.length > 0 ? prepared.error : null) ??
      undefined,
  }

  const path =
    view.kind === "project"
      ? folderPath(projectsStore.projects, view.projectId)
      : []
  const root = path[0]
  const inTrash = view.kind === "trash"
  const feedTitle: ReactNode =
    view.kind === "favorites" ? (
      "My favorites"
    ) : inTrash ? (
      "Trash"
    ) : view.kind === "project" && root ? (
      path.length === 1 ? (
        root.name
      ) : (
        <nav
          aria-label="Folder path"
          className="flex min-w-0 flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => changeView({ kind: "project", projectId: root.id })}
          >
            All
          </button>
          {path.slice(1).map((folder, index, rest) => (
            <span key={folder.id} className="flex min-w-0 items-center gap-1.5">
              <span className="text-muted-foreground">/</span>
              {index === rest.length - 1 ? (
                <span className="truncate" aria-current="page">
                  {folder.name}
                </span>
              ) : (
                <button
                  type="button"
                  className="truncate text-muted-foreground hover:text-foreground"
                  onClick={() =>
                    changeView({ kind: "project", projectId: folder.id })
                  }
                >
                  {folder.name}
                </button>
              )}
            </span>
          ))}
        </nav>
      )
    ) : (
      "My generations"
    )
  const emptyTitle = isFiltering(filters)
    ? "Nothing matches these filters"
    : inTrash
      ? "Trash is empty"
      : view.kind === "favorites"
        ? "No favorites yet"
        : selectedProject
          ? `Nothing in ${selectedProject.name} yet`
          : "No generations yet"
  const emptyDescription = isFiltering(filters)
    ? "Clear the filters to see everything here."
    : inTrash
      ? "Items you move to Trash show up here until you delete them for good."
      : view.kind === "favorites"
        ? "Hover a generation and choose “Add to favorites”."
        : selectedProject
          ? "Generate here, upload files, or drag generations onto a folder in the sidebar."
          : "Describe an idea below, then generate the first result."

  const selectedItems = visibleItems.filter((i) => selected.has(i.id))
  const toggleSelect = (item: GalleryItem) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(item.id)) next.delete(item.id)
      else next.add(item.id)
      return next
    })
  const selectGroup = (items: GalleryItem[], select: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      for (const item of items)
        if (select) next.add(item.id)
        else next.delete(item.id)
      return next
    })

  const toolbar = (
    <>
      <FilterMenu value={filters} onChange={setFilters} models={feedModels} />
      <ViewMenu value={feedView} onChange={setFeedView} />
      {view.kind === "project" ? (
        <>
          <button
            type="button"
            className={toolbarButton}
            onClick={() => uploadInputRef.current?.click()}
            disabled={uploading > 0}
          >
            {uploading > 0 ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {uploading > 0 ? "Uploading…" : "Upload"}
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            hidden
            onChange={(e) => {
              void handleUpload(e.target.files)
              e.target.value = ""
            }}
          />
        </>
      ) : null}
      {inTrash && baseItems.length > 0 ? (
        <button
          type="button"
          className={cn(toolbarButton, "text-destructive hover:text-destructive")}
          onClick={() => setConfirm("empty")}
        >
          <Trash2 className="size-4" /> Empty trash
        </button>
      ) : null}
    </>
  )

  const projectCallbacks: ProjectCallbacks = {
    onCreateProject: (name, details) => createProject(name, details),
    onOpenProject: (p) => changeView({ kind: "project", projectId: p.id }),
  }

  const sidebar = (
      <StudioSidebar
        title={title}
        view={view}
        onViewChange={changeView}
        onBack={() => changeView(mainView)}
        projects={projects}
        favoriteCount={favoriteIds.length}
        trashCount={trashCount}
        onCreateProject={createProject}
        onEditProject={editProject}
        onDeleteProject={deleteProject}
        onMoveProject={moveProject}
        onMoveRun={moveRun}
        collapsed={!compact && collapsed}
        onCollapsedChange={compact ? () => setNavigationOpen(false) : setCollapsed}
        keyStatus={keyStatus}
        onOpenKey={() => {
          setNavigationOpen(false)
          setKeyOpen(true)
        }}
      />
  )

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background lg:flex-row">
      {compact ? (
        <header className="flex shrink-0 items-center gap-2 border-b border-white/10 px-2 py-1">
          <NavigationDialog.Root open={navigationOpen} onOpenChange={setNavigationOpen}>
            <NavigationDialog.Trigger
              render={<Button variant="ghost" className="size-11" aria-label="Open navigation"><Menu /></Button>}
            />
            <NavigationDialog.Portal>
              <NavigationDialog.Backdrop className="fixed inset-0 z-40 bg-black/60" />
              <NavigationDialog.Popup className="fixed inset-y-0 left-0 z-50 outline-none">
                <NavigationDialog.Title className="sr-only">Studio navigation</NavigationDialog.Title>
                {sidebar}
              </NavigationDialog.Popup>
            </NavigationDialog.Portal>
          </NavigationDialog.Root>
          <span className="min-w-0 flex-1 text-sm font-semibold">{title}</span>
          <AppSettingsButton compact />
        </header>
      ) : sidebar}
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {view.kind === "home" ? (
          <HomeState
            title={headline}
            items={galleryItems}
            projects={topProjects}
            dock={dock}
            onOpenAllProjects={() => changeView({ kind: "projects" })}
            onUseTemplate={handleUseTemplate}
            {...projectCallbacks}
          />
        ) : view.kind === "projects" ? (
          <ProjectsPage projects={topProjects} {...projectCallbacks} />
        ) : (
          <FeedState
            dock={dock}
            feed={{
              items: visibleItems,
              title: feedTitle,
              grouped: mounted ? feedView.splitByDate : true,
              density: mounted ? feedView.cardSize : undefined,
              toolbar,
              emptyState: {
                images: heroImages(galleryItems),
                title: emptyTitle,
                description: emptyDescription,
              },
              before:
                selected.size > 0 ? (
                  <SelectionBar
                    count={selectedItems.length}
                    inTrash={inTrash}
                    onClear={() => setSelected(new Set())}
                    onFavorite={() => {
                      for (const item of selectedItems)
                        if (!favoriteSet.has(item.id)) toggleFavorite(item.id)
                      toast("Added to favorites.")
                    }}
                    onMove={() => setMoving(selectedItems)}
                    onTrash={() => setTrashed(selectedItems, true)}
                    onRestore={() => setTrashed(selectedItems, false)}
                    onDeleteForever={() => setConfirm("delete")}
                  />
                ) : undefined,
              selectedIds: selected,
              onToggleSelect: toggleSelect,
              onSelectGroup: selectGroup,
              favoriteIds: favoriteSet,
              ...(inTrash
                ? {
                    onRestore: (item) => setTrashed([item], false),
                    onDeleteForever: (item) => deleteForever([item]),
                  }
                : {
                    onDelete: (item) => setTrashed([item], true),
                    onMove: (item) => setMoving([item]),
                    onToggleFavorite: (item) => toggleFavorite(item.id),
                    onRecreate: recreate,
                    onReference: referenceItem,
                  }),
            }}
          />
        )}
      </main>
      <FolderPickerDialog
        open={moving !== null}
        onOpenChange={(open) => !open && setMoving(null)}
        title={
          moving && moving.length > 1
            ? `Move ${moving.length} items to…`
            : "Move to…"
        }
        folders={folderOptions}
        currentId={
          moving && moving.length === 1 ? moving[0]!.projectId : undefined
        }
        onPick={(folderId) => {
          if (moving) moveItems(moving, folderId)
          setSelected(new Set())
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={
          confirm === "empty"
            ? "Empty trash?"
            : `Delete ${selectedItems.length === 1 ? "1 item" : `${selectedItems.length} items`} forever?`
        }
        body="This can't be undone. The items are removed from this browser's history."
        confirmLabel={confirm === "empty" ? "Empty trash" : "Delete forever"}
        onConfirm={() =>
          deleteForever(confirm === "empty" ? baseItems : selectedItems)
        }
      />
      <Toaster />
      {!compact && <AppSettingsButton />}
      <KeyDialog
        open={keyOpen}
        onOpenChange={setKeyOpen}
        status={keyStatus}
        onStatusChange={setKeyStatus}
      />
    </div>
  )
}
