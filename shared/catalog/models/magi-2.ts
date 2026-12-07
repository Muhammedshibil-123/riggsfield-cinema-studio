import { urls } from "../mappers"
import type { GenerationPlane, ModelEntry, PlatformRequest } from "../types"

function mapMagi(plane: GenerationPlane): PlatformRequest {
  const start = urls(plane, "start")[0]
  const refs = urls(plane, "reference")
  const prompt = plane.prompt.text.trim()
  const body = {
    ...(prompt ? { prompt } : {}),
    duration: plane.settings.duration,
    resolution: "1080p",
    aspect_ratio: plane.settings.aspectRatio,
    generate_audio: plane.settings.generateAudio,
  }
  if (start && refs.length) throw new Error("Use either a start frame or references, not both.")
  if (start) return { path: "sand/magi-2/image-to-video", body: { ...body, image_url: start } }
  if (refs.length) return { path: "sand/magi-2/reference-to-video", body: { ...body, image_urls: refs } }
  if (!prompt) throw new Error("A prompt is required for MAGI-2 text to video.")
  return { path: "sand/magi-2/text-to-video", body }
}

export const magi2: ModelEntry = {
  id: "magi-2",
  surface: "video",
  label: "MAGI-2",
  roles: { start: 1, reference: 4 },
  mediaModes: [
    { id: "frames", label: "Text / Frame", roles: { start: 1 } },
    { id: "references", label: "References", roles: { reference: 4 }, requireAny: true },
  ],
  settings: {
    aspectRatio: { type: "enum", values: ["16:9", "9:16", "1:1"], default: "16:9" },
    duration: { type: "range", min: 4, max: 30, default: 5 },
    generateAudio: { type: "boolean", default: true },
  },
  order: 70,
  toPlatform: mapMagi,
}

const models = [magi2]
export default models
