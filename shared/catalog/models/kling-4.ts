import { urls } from "../mappers"
import type { GenerationPlane, ModelEntry, PlatformRequest } from "../types"

/** Kling 4.0 and Kling 4.0 Flash: text, image (first/last frame), reference and video edit. */
function mapKling4(plane: GenerationPlane, prefix: string, flash: boolean): PlatformRequest {
  const start = urls(plane, "start")[0]
  const end = urls(plane, "end")[0]
  const refs = urls(plane, "reference")
  const videos = urls(plane, "video")
  const prompt = plane.prompt.text.trim()
  const base = {
    ...(prompt ? { prompt } : {}),
    duration: plane.settings.duration,
    resolution: flash ? "720p" : plane.settings.resolution,
  }
  if (start && (refs.length || videos.length))
    throw new Error("Use either frames or references, not both.")
  if (end && !start) throw new Error("Add a start frame before an end frame.")
  if (start)
    return {
      path: `${prefix}/image-to-video`,
      body: {
        ...base,
        image_url: start,
        ...(!flash && end ? { end_image_url: end } : {}),
      },
    }
  if (refs.length || videos.length)
    return {
      path: `${prefix}/reference-to-video`,
      body: {
        ...base,
        aspect_ratio: plane.settings.aspectRatio,
        ...(refs.length ? { image_urls: refs } : {}),
        ...(videos.length ? { video_urls: videos } : {}),
      },
    }
  return {
    path: `${prefix}/text-to-video`,
    body: { ...base, aspect_ratio: plane.settings.aspectRatio },
  }
}

function mapKling4Edit(plane: GenerationPlane, prefix: string, flash: boolean): PlatformRequest {
  const source = urls(plane, "source")[0]
  const refs = urls(plane, "reference")
  const videos = urls(plane, "video")
  return {
    path: `${prefix}/video-edit`,
    body: {
      prompt: plane.prompt.text.trim(),
      video_url: source,
      duration: plane.settings.duration,
      resolution: flash ? "720p" : plane.settings.resolution,
      aspect_ratio: plane.settings.aspectRatio,
      ...(!flash && refs.length ? { image_urls: refs } : {}),
      ...(!flash && videos.length ? { video_urls: videos } : {}),
    },
  }
}

const ASPECT = ["16:9", "9:16", "1:1", "21:9"] as const

const kling4Settings = {
  aspectRatio: { type: "enum", values: ASPECT, default: "16:9" },
  resolution: { type: "enum", values: ["720p", "1080p"], default: "1080p" },
  duration: { type: "range", min: 3, max: 30, default: 10 },
} as const satisfies ModelEntry["settings"]

const flashSettings = {
  aspectRatio: { type: "enum", values: ASPECT, default: "16:9" },
  duration: { type: "range", min: 3, max: 20, default: 10 },
} as const satisfies ModelEntry["settings"]

const frameModes = (refs: number, videos: number) => [
  { id: "frames", label: "Text / Frames", roles: { start: 1, end: 1 } },
  {
    id: "references",
    label: "References",
    roles: { reference: refs, video: videos },
    requireAny: true,
  },
]

export const kling4: ModelEntry = {
  id: "kling-4",
  surface: "video",
  label: "Kling 4.0",
  roles: { start: 1, end: 1, reference: 10, video: 5 },
  mediaModes: frameModes(10, 5),
  settings: kling4Settings,
  icon: "kling",
  order: 26,
  toPlatform: (plane) => mapKling4(plane, "kling-video/v4.0", false),
}

export const kling4Edit: ModelEntry = {
  id: "kling-4-edit",
  surface: "video",
  label: "Kling 4.0 Video Edit",
  roles: { source: 1, reference: 10, video: 4 },
  requiredRoles: ["source"],
  requirePrompt: true,
  settings: kling4Settings,
  icon: "kling",
  order: 27,
  toPlatform: (plane) => mapKling4Edit(plane, "kling-video/v4.0", false),
}

export const kling4Flash: ModelEntry = {
  id: "kling-4-flash",
  surface: "video",
  label: "Kling 4.0 Flash",
  roles: { start: 1, reference: 10, video: 5 },
  mediaModes: [
    { id: "frames", label: "Text / Frame", roles: { start: 1 } },
    {
      id: "references",
      label: "References",
      roles: { reference: 10, video: 5 },
      requireAny: true,
    },
  ],
  settings: flashSettings,
  icon: "kling",
  order: 28,
  toPlatform: (plane) => mapKling4(plane, "kling-video/v4.0-flash", true),
}

export const kling4FlashEdit: ModelEntry = {
  id: "kling-4-flash-edit",
  surface: "video",
  label: "Kling 4.0 Flash Video Edit",
  roles: { source: 1 },
  requiredRoles: ["source"],
  requirePrompt: true,
  settings: flashSettings,
  icon: "kling",
  order: 29,
  toPlatform: (plane) => mapKling4Edit(plane, "kling-video/v4.0-flash", true),
}

const models = [kling4, kling4Edit, kling4Flash, kling4FlashEdit]
export default models
