import { create } from "zustand"
import { persist } from "zustand/middleware"

import type { HiggsfieldUploadTicket, Provider } from "@shared/api"
import type { GenerationPlane, MediaItem, MediaKind } from "@shared/catalog/types"
import { mediaKindFromMime, parseUploadTicket, requireUploadContentType } from "@shared/upload-contract"

import { api, apiFetch, ApiError } from "@/lib/api"
import { browserStorage } from "@/lib/browser-storage"
import {
  deleteLocalFiles,
  getRemoteCopy,
  isLocalUrl,
  readLocalFile,
  saveLocalFile,
  setRemoteCopy,
} from "@/lib/local-media"

export type AssetKind = MediaKind

/** A media reference: `src` is a public https link or a `/local-media/` file in this browser. */
export interface AssetSelection {
  id: string
  src: string
  kind: AssetKind
  name?: string
}

export interface AssetLibraryItem extends AssetSelection {
  source: "upload" | "generation"
  createdAt: number
  /** Project folder the file was uploaded into; shown in that folder's feed. */
  projectId?: string
  /** Width / height, when known. */
  aspect?: number
  trashedAt?: number
}

/** Same limit the Worker uses for Vivix (Higgsfield takes more, but one rule is simpler). */
let session = 0

export function selectUploadAccount(id?: string) {
  session++
  useUploads.persist.setOptions({ name: "studio.uploads.inactive" })
  useUploads.setState({ items: [] })
  if (id) {
    useUploads.persist.setOptions({ name: `studio.uploads.v3.${id}` })
    return useUploads.persist.rehydrate()
  }
}

export const MAX_UPLOAD_BYTES = 95 * 1024 * 1024

type UploadsState = {
  items: AssetLibraryItem[]
  add: (item: AssetLibraryItem) => void
  remove: (ids: readonly string[]) => void
  /** Files uploads into a folder (undefined = no folder). */
  move: (ids: readonly string[], projectId: string | undefined) => void
  setTrashed: (ids: readonly string[], trashed: boolean) => void
}

function patchItems(
  items: AssetLibraryItem[],
  ids: readonly string[],
  patch: (item: AssetLibraryItem) => AssetLibraryItem
) {
  const targets = new Set(ids)
  return items.map((i) => (targets.has(i.id) ? patch(i) : i))
}

/**
 * Uploaded reference files. They stay in this browser only (the list in
 * localStorage, the files in IndexedDB); other devices don't see them. If the
 * browser's data is cleared, upload them again.
 */
export const useUploads = create<UploadsState>()(
  persist(
    (set, get) => ({
      items: [],
      add: (item) => set((s) => ({ items: [item, ...s.items.filter((i) => i.id !== item.id)] })),
      remove: (ids) => {
        const gone = get().items.filter((i) => ids.includes(i.id))
        set((s) => ({ items: s.items.filter((i) => !ids.includes(i.id)) }))
        void deleteLocalFiles(gone.map((i) => i.src)).catch(() => {})
      },
      move: (ids, projectId) =>
        set((s) => ({
          items: patchItems(s.items, ids, ({ projectId: _old, ...rest }) => {
            void _old
            return projectId ? { ...rest, projectId } : rest
          }),
        })),
      setTrashed: (ids, trashed) =>
        set((s) => ({
          items: patchItems(s.items, ids, ({ trashedAt: _old, ...rest }) => {
            void _old
            return trashed ? { ...rest, trashedAt: Date.now() } : rest
          }),
        })),
    }),
    { name: "studio.uploads.inactive", skipHydration: true, storage: browserStorage() }
  )
)

/** Width / height of an image or video file, or undefined if it can't be read. */
function measureAspect(file: Blob, kind: AssetKind): Promise<number | undefined> {
  if (kind === "audio") return Promise.resolve(undefined)
  const url = URL.createObjectURL(file)
  const done = (value: number | undefined) => {
    URL.revokeObjectURL(url)
    return value
  }
  return new Promise((resolve) => {
    if (kind === "video") {
      const video = document.createElement("video")
      video.preload = "metadata"
      video.onloadedmetadata = () => resolve(done(video.videoWidth / video.videoHeight || undefined))
      video.onerror = () => resolve(done(undefined))
      video.src = url
    } else {
      const img = new Image()
      img.onload = () => resolve(done(img.naturalWidth / img.naturalHeight || undefined))
      img.onerror = () => resolve(done(undefined))
      img.src = url
    }
  })
}

export function kindOf(file: File): AssetKind {
  return mediaKindFromMime(file.type)
}

/** Saves a reference file in this browser. Nothing is uploaded until it is used. */
export async function uploadAsset(file: File, projectId?: string): Promise<AssetLibraryItem> {
  requireUploadContentType(file.type)
  if (file.size > MAX_UPLOAD_BYTES)
    throw new Error(`${file.name} is too large. Files up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB can be used.`)
  const kind = kindOf(file)
  const current = session
  const [src, aspect] = await Promise.all([saveLocalFile(file, file.name), measureAspect(file, kind)])
  if (current !== session) throw new Error("Account changed during upload.")
  const item: AssetLibraryItem = {
    id: src,
    src,
    kind,
    name: file.name,
    source: "upload",
    createdAt: Date.now(),
    ...(projectId ? { projectId } : {}),
    ...(aspect ? { aspect } : {}),
  }
  useUploads.getState().add(item)
  return item
}

/**
 * Replaces this browser's files in a job with links the provider can fetch:
 * Higgsfield files go straight to Higgsfield storage, Vivix files are passed
 * through our Worker. Each file is sent to a provider once and remembered.
 * Google jobs run in the browser and read the files directly, so they are left alone.
 */
export async function withProviderMedia(plane: GenerationPlane, provider: Provider): Promise<GenerationPlane> {
  if (provider === "google") return plane
  const media: GenerationPlane["media"] = {}
  for (const [role, items] of Object.entries(plane.media) as [keyof GenerationPlane["media"], MediaItem[]][]) {
    media[role] = await Promise.all(
      (items ?? []).map(async (item) =>
        isLocalUrl(item.url) ? { ...item, url: await providerCopy(item.url, provider) } : item
      )
    )
  }
  return { ...plane, media }
}

async function providerCopy(url: string, provider: "higgsfield" | "vivix"): Promise<string> {
  const cached = await getRemoteCopy(url, provider)
  if (cached) return cached
  const file = await readLocalFile(url)
  if (!file)
    throw new Error("A reference file is no longer in this browser. Remove it and upload it again.")
  const type = requireUploadContentType(file.type || file.blob.type)
  const remote =
    provider === "higgsfield" ? await sendToHiggsfield(file.blob, type) : await sendToVivix(file.blob, type, file.name)
  await setRemoteCopy(url, provider, remote)
  return remote
}

export async function sendToHiggsfield(blob: Blob, contentType: string): Promise<string> {
  const ticket = parseUploadTicket(
    await api<HiggsfieldUploadTicket>("/api/uploads/higgsfield", { json: { contentType } }),
    contentType
  )
  // Straight to Higgsfield storage; no key or cookies go with it.
  const res = await fetch(ticket.upload_url, {
    method: "PUT",
    headers: ticket.upload_headers,
    body: blob,
    credentials: "omit",
  })
  if (!res.ok) throw new Error(`Reference upload failed (${res.status}). Try again.`)
  return ticket.public_url
}

export async function sendToVivix(blob: Blob, contentType: string, name: string): Promise<string> {
  const res = await apiFetch("/api/uploads/vivix", {
    method: "POST",
    body: blob,
    headers: { "Content-Type": contentType, "X-File-Name": encodeURIComponent(name) },
  })
  const payload = (await res.json().catch(() => null)) as { url?: unknown; error?: unknown } | null
  if (!res.ok || typeof payload?.url !== "string")
    throw new ApiError(
      res.status,
      typeof payload?.error === "string" ? payload.error : `Upload failed (${res.status}). Try again.`
    )
  return payload.url
}
