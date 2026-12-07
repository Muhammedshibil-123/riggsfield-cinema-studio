import type { GalleryItem } from "@/components/studio/gallery/gallery-types"
import type { AssetLibraryItem } from "@/lib/studio/uploads"

import type { RunRecord } from "./history"

/** One feed tile per result URL; a running or failed run is a single placeholder tile. */
export function runToGalleryItems(run: RunRecord): GalleryItem[] {
  const base = {
    runId: run.id,
    ...(run.projectId ? { projectId: run.projectId } : {}),
    createdAt: run.createdAt,
    width: run.aspect,
    height: 1,
    prompt: run.prompt,
    alt: run.prompt || run.modelLabel,
    modelLabel: run.modelLabel,
    settings: run.settings,
    groupId: "all",
    groupLabel: "",
    ...(run.trashedAt ? { trashed: true } : {}),
  }
  if (run.status !== "completed") {
    return [
      {
        ...base,
        id: run.id,
        kind: run.surface,
        status: run.status === "running" ? "generating" : "failed",
        src: "",
        ...(run.error ? { failureLabel: run.error } : {}),
      },
    ]
  }
  return run.urls.map((url, index) => ({
    ...base,
    id: run.urls.length > 1 ? `${run.id}:${index}` : run.id,
    kind: run.surface,
    status: "ready",
    src: run.surface === "video" ? "" : url,
    ...(run.surface === "video" ? { videoSrc: url } : {}),
  }))
}

/** A file uploaded into a project, shown in that project's feed. */
export function uploadToGalleryItem(upload: AssetLibraryItem): GalleryItem {
  return {
    id: `upload:${upload.id}`,
    runId: upload.id,
    ...(upload.projectId ? { projectId: upload.projectId } : {}),
    createdAt: upload.createdAt,
    kind: upload.kind === "video" ? "video" : "image",
    status: "ready",
    src: upload.kind === "video" ? "" : upload.src,
    ...(upload.kind === "video" ? { videoSrc: upload.src } : {}),
    width: upload.aspect ?? 1,
    height: 1,
    prompt: upload.name ?? "Upload",
    alt: upload.name ?? "Uploaded file",
    modelLabel: "Upload",
    settings: {},
    groupId: "all",
    groupLabel: "",
    source: "upload",
    ...(upload.trashedAt ? { trashed: true } : {}),
  }
}

/** Day label for "Split by date": Today, Yesterday, or the full date. */
export function dayLabel(time: number, now = Date.now()): string {
  const day = new Date(time)
  day.setHours(0, 0, 0, 0)
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000)
  if (diff === 0) return "Today"
  if (diff === 1) return "Yesterday"
  return day.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  })
}

export function runToLibraryItems(run: RunRecord): AssetLibraryItem[] {
  if (run.status !== "completed") return []
  return run.urls.map((url) => ({
    id: url,
    src: url,
    kind: run.surface,
    name: run.prompt.slice(0, 60),
    source: "generation",
    createdAt: run.createdAt,
  }))
}
