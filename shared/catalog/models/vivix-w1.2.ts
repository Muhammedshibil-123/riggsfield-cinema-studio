import { urls } from "../mappers"
import type { GenerationPlane, ModelEntry, PlatformRequest } from "../types"

/** Vivix W1.2 world video model. Runs on api.vivix.ai with the Vivix key, not Higgsfield.
    `path` here is the Vivix model id; the server action sends it as `model`. */
const SPEED_TO_MODEL: Record<string, string> = {
  Standard: "vivix-w1.2",
  Auto: "vivix-w1.2-auto",
  Fast: "vivix-w1.2-fast",
  "Ultra Fast": "vivix-w1.2-ultrafast",
}

function mapVivix(plane: GenerationPlane): PlatformRequest {
  const start = urls(plane, "start")[0]
  const end = urls(plane, "end")[0]
  const refs = urls(plane, "reference")
  const videos = urls(plane, "video")
  const audios = urls(plane, "audio")
  if ((start || end) && (refs.length || videos.length || audios.length))
    throw new Error(
      "Vivix: use either start/end frames or references, not both."
    )
  if (end && !start) throw new Error("Add a start frame before an end frame.")
  const speed = String(plane.settings.speed ?? "Standard")
  return {
    path: SPEED_TO_MODEL[speed] ?? "vivix-w1.2",
    body: {
      prompt: plane.prompt.text.trim(),
      duration: plane.settings.duration,
      aspect_ratio: plane.settings.aspectRatio,
      resolution: plane.settings.resolution,
      output_format: "mp4",
      ...(start ? { first_frame_image: start } : {}),
      ...(end ? { last_frame_image: end } : {}),
      ...(refs.length ? { ref_images: refs.map((url) => ({ url })) } : {}),
      ...(videos.length ? { ref_videos: videos.map((url) => ({ url })) } : {}),
      ...(audios.length ? { ref_audios: audios.map((url) => ({ url })) } : {}),
      pe_mode: plane.settings.enhancedPrompt ? "enhanced" : "standard",
    },
  }
}

export const vivixW12: ModelEntry = {
  id: "vivix-w1.2",
  surface: "video",
  label: "Vivix W1.2",
  provider: "vivix",
  roles: { start: 1, end: 1, reference: 8, video: 4, audio: 4 },
  mediaModes: [
    { id: "frames", label: "Text / Frames", roles: { start: 1, end: 1 } },
    {
      id: "references",
      label: "References",
      roles: { reference: 8, video: 4, audio: 4 },
      requireAny: true,
    },
  ],
  requirePrompt: true,
  settings: {
    speed: {
      type: "enum",
      values: ["Standard", "Auto", "Fast", "Ultra Fast"],
      default: "Standard",
    },
    aspectRatio: {
      type: "enum",
      values: ["16:9", "9:16", "1:1", "4:3", "3:4"],
      default: "16:9",
    },
    resolution: {
      type: "enum",
      values: ["720p", "1080p", "1440p"],
      default: "720p",
    },
    duration: { type: "range", min: 5, max: 15, default: 5 },
    enhancedPrompt: { type: "boolean", default: false },
  },
  icon: "vivix",
  order: 5,
  toPlatform: mapVivix,
}

const models = [vivixW12]
export default models
