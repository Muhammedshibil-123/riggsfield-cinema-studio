
import { useState } from "react"
import { ChevronRight, FolderPlus, Lock } from "lucide-react"

import type { ProjectDetails } from "@/lib/studio/projects"
import { cn } from "@/lib/utils"

import { FolderDialog } from "./project-dialogs"

export interface MyProjectsProject {
  id: string
  name: string
  parentId?: string
  color?: string
  description?: string
  /** Direct subfolders. */
  folderCount?: number
  /** Generations filed directly in this folder. */
  generationCount: number
  cover?: string
  /** Up to four stills from this folder and its subfolders. */
  previews?: string[]
  updatedAt?: number
}

export interface MyProjectsProps {
  /** Top-level projects, already sorted. */
  projects: MyProjectsProject[]
  onCreateProject: (name: string, details: ProjectDetails) => void | Promise<void>
  onOpenProject: (project: MyProjectsProject) => void
  /** Heading link to the All projects page; omit on that page. */
  onOpenAll?: () => void
  /** Show at most this many projects (Home). */
  limit?: number
  title?: string
  className?: string
}

function Thumb({ src }: { src?: string }) {
  return src ? (
    <img src={src} alt="" className="size-full min-h-0 object-cover" />
  ) : (
    <span aria-hidden className="block size-full bg-white/[0.04]" />
  )
}

/** Big still on the left, two small ones stacked on the right. */
function Mosaic({ images }: { images: string[] }) {
  if (images.length <= 1)
    return (
      <div className="aspect-[4/3] overflow-hidden rounded-xl bg-white/[0.04]">
        <Thumb src={images[0]} />
      </div>
    )
  return (
    <div className="grid aspect-[4/3] grid-cols-[2fr_1fr] gap-1 overflow-hidden rounded-xl">
      <Thumb src={images[0]} />
      <div className="grid min-h-0 grid-rows-2 gap-1">
        <Thumb src={images[1]} />
        <Thumb src={images[2]} />
      </div>
    </div>
  )
}

export function ProjectCard({
  project,
  onOpen,
}: {
  project: MyProjectsProject
  onOpen: () => void
}) {
  const images = project.previews?.length
    ? project.previews
    : project.cover
      ? [project.cover]
      : []
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${project.name}`}
      className="group flex min-w-0 flex-col gap-2 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background focus-visible:outline-none"
    >
      <div className="transition-opacity group-hover:opacity-85">
        <Mosaic images={images} />
      </div>
      <div className="flex min-w-0 items-center gap-2 px-0.5">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {project.name}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <Lock className="size-3" /> Private
        </span>
      </div>
    </button>
  )
}

/** "My projects" — the project cards on Home and the All projects page. */
export function MyProjects({
  projects,
  onCreateProject,
  onOpenProject,
  onOpenAll,
  limit,
  title = "My projects",
  className,
}: MyProjectsProps) {
  const [creating, setCreating] = useState(false)
  const shown = limit ? projects.slice(0, limit) : projects
  return (
    <section className={cn("flex w-full flex-col gap-4", className)}>
      {onOpenAll ? (
        <button
          type="button"
          onClick={onOpenAll}
          className="flex w-fit items-center gap-1 text-base font-semibold hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {title}
          <ChevronRight className="size-4 text-muted-foreground" />
        </button>
      ) : (
        <h2 className="text-base font-semibold">{title}</h2>
      )}
      <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(min(100%,160px),1fr))] gap-4">
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="group flex min-w-0 flex-col gap-2 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          <span className="flex aspect-[4/3] items-center justify-center rounded-xl border border-white/8 bg-white/[0.03] transition-colors group-hover:bg-white/[0.06]">
            <span className="flex size-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-muted-foreground group-hover:text-foreground">
              <FolderPlus className="size-4" />
            </span>
          </span>
          <span className="px-0.5 text-sm font-medium">Create new project</span>
        </button>
        {shown.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            onOpen={() => onOpenProject(project)}
          />
        ))}
      </div>
      <FolderDialog
        open={creating}
        onOpenChange={setCreating}
        title="New project"
        placeholder="My project"
        onSubmit={onCreateProject}
      />
    </section>
  )
}
