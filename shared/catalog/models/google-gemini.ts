import { urls } from "../mappers"
import type { GenerationPlane, ModelEntry, PlatformRequest } from "../types"

/** Google models, run on the Gemini API with the AI Studio key. `path` is the
    Google model id; the server action sends the body to `submitGoogle`. */
function mapOmni(plane: GenerationPlane): PlatformRequest {
  const start = urls(plane, "start")[0]
  const end = urls(plane, "end")[0]
  const refs = urls(plane, "reference")
  if ((start || end) && refs.length)
    throw new Error("Gemini Omni: use either start/end frames or references.")
  if (end && !start) throw new Error("Add a start frame before an end frame.")
  const seconds = Number(plane.settings.duration)
  if (end && seconds > 10)
    throw new Error("With start and end frames, duration must be 10s or less.")
  const text = plane.prompt.text.trim()
  return {
    path: "gemini-omni-1.2-flash",
    body: {
      prompt: end
        ? `Use the first image as the first frame and the second image as the last frame. ${text}`
        : start
          ? `Use the image as the first frame. ${text}`
          : text,
      images: start ? [start, ...(end ? [end] : [])] : refs,
      responseFormat: {
        type: "video",
        aspect_ratio: plane.settings.aspectRatio,
        resolution: plane.settings.resolution,
        duration: `${seconds}s`,
        delivery: "uri",
      },
    },
  }
}

export const geminiOmniFlash: ModelEntry = {
  id: "gemini-omni-flash",
  surface: "video",
  label: "Google Gemini Omni Flash",
  provider: "google",
  roles: { start: 1, end: 1, reference: 6 },
  mediaModes: [
    { id: "frames", label: "Text / Frames", roles: { start: 1, end: 1 } },
    {
      id: "references",
      label: "References",
      roles: { reference: 6 },
      requireAny: true,
    },
  ],
  requirePrompt: true,
  settings: {
    aspectRatio: { type: "enum", values: ["16:9", "9:16"], default: "16:9" },
    resolution: {
      type: "enum",
      values: ["360p", "720p", "1080p", "4k"],
      default: "720p",
    },
    duration: { type: "range", min: 3, max: 15, default: 5 },
  },
  icon: "google",
  order: 6,
  toPlatform: mapOmni,
}

/** `imageSize` is left out for models with one fixed size. */
function mapImage(modelId: string) {
  return (plane: GenerationPlane): PlatformRequest => ({
    path: modelId,
    body: {
      prompt: plane.prompt.text.trim(),
      images: urls(plane, "reference"),
      responseFormat: {
        type: "image",
        mime_type: "image/jpeg",
        aspect_ratio: plane.settings.aspectRatio,
        ...(plane.settings.resolution
          ? { image_size: plane.settings.resolution }
          : {}),
      },
    },
  })
}

const ASPECTS = [
  "1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "4:5", "5:4", "21:9",
] as const
const WIDE_ASPECTS = [...ASPECTS, "4:1", "1:4", "8:1", "1:8"] as const

function nanoBanana(
  id: string,
  label: string,
  apiModel: string,
  options: {
    aspects?: readonly string[]
    sizes?: readonly string[]
    references: number
    order: number
  }
): ModelEntry {
  return {
    id,
    surface: "image",
    label,
    provider: "google",
    roles: { reference: options.references },
    requirePrompt: true,
    settings: {
      aspectRatio: {
        type: "enum",
        values: options.aspects ?? ASPECTS,
        default: "1:1",
      },
      ...(options.sizes
        ? {
            resolution: {
              type: "enum" as const,
              values: options.sizes,
              default: "1K",
            },
          }
        : {}),
    },
    icon: "google",
    order: options.order,
    toPlatform: mapImage(apiModel),
  }
}

export const nanoBananaPro = nanoBanana(
  "nano-banana-pro",
  "Nano Banana Pro",
  "gemini-3-pro-image",
  { sizes: ["1K", "2K", "4K"], references: 14, order: 99 }
)
export const nanoBanana21 = nanoBanana(
  "nano-banana-2.1",
  "Nano Banana 2.1",
  "gemini-nano-banana-2.1",
  { aspects: WIDE_ASPECTS, sizes: ["1K", "2K", "4K"], references: 14, order: 100 }
)
export const nanoBanana2 = nanoBanana(
  "nano-banana-2",
  "Nano Banana 2",
  "gemini-3.1-flash-image",
  { aspects: WIDE_ASPECTS, sizes: ["512px", "1K", "2K", "4K"], references: 14, order: 101 }
)
export const nanoBanana2Lite = nanoBanana(
  "nano-banana-2-lite",
  "Nano Banana 2 Lite",
  "gemini-3.1-flash-lite-image",
  { references: 3, order: 102 }
)
export const nanoBananaClassic = nanoBanana(
  "nano-banana",
  "Nano Banana (legacy)",
  "gemini-2.5-flash-image",
  { references: 3, order: 103 }
)

const models = [
  geminiOmniFlash,
  nanoBananaPro,
  nanoBanana21,
  nanoBanana2,
  nanoBanana2Lite,
  nanoBananaClassic,
]
export default models
