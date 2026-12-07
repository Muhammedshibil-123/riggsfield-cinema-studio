import { SOUL_ASPECT } from "../tokens"
import { urls } from "../mappers"
import type { GenerationPlane, ModelEntry, PlatformRequest } from "../types"

const COMMON_ASPECT = ["1:1", "4:3", "3:4", "16:9", "9:16", "21:9"] as const

function promptOf(plane: GenerationPlane) {
  return plane.prompt.text.trim()
}

/** Text to image, or edit when reference images are attached. */
function mapTextOrEdit(plane: GenerationPlane, text: string, edit: string): PlatformRequest {
  const refs = urls(plane, "reference")
  const body = {
    prompt: promptOf(plane),
    resolution: plane.settings.resolution,
    aspect_ratio: plane.settings.aspectRatio,
  }
  return refs.length
    ? { path: edit, body: { ...body, image_urls: refs } }
    : { path: text, body }
}

export const klingImage4: ModelEntry = {
  id: "kling-image-4",
  surface: "image",
  label: "Kling Image 4.0",
  roles: { reference: 10 },
  requirePrompt: true,
  settings: {
    aspectRatio: { type: "enum", values: ["auto", ...COMMON_ASPECT], default: "auto" },
    resolution: { type: "enum", values: ["2k", "4k", "8k"], default: "2k" },
  },
  icon: "kling",
  order: 20,
  toPlatform: (plane) => mapTextOrEdit(plane, "kling-image/v4.0/text-to-image", "kling-image/v4.0/edit"),
}

export const seedream5Pro: ModelEntry = {
  id: "seedream-5-pro",
  surface: "image",
  label: "Seedream 5.0 Pro",
  roles: { reference: 10 },
  requirePrompt: true,
  settings: {
    aspectRatio: { type: "enum", values: COMMON_ASPECT, default: "1:1" },
    resolution: { type: "enum", values: ["1k", "1.5k", "2k"], default: "2k" },
  },
  icon: "seedance",
  order: 21,
  toPlatform: (plane) => mapTextOrEdit(plane, "bytedance/seedream/v5.0/pro/text-to-image", "bytedance/seedream/v5.0/pro/edit"),
}

export const marketingStudioImage: ModelEntry = {
  id: "marketing-studio-image",
  surface: "image",
  label: "Marketing Studio Image",
  roles: {},
  requirePrompt: true,
  settings: {
    aspectRatio: { type: "enum", values: ["auto", ...COMMON_ASPECT], default: "auto" },
    resolution: { type: "enum", values: ["1k", "2k", "4k"], default: "2k" },
    quality: { type: "enum", values: ["low", "medium", "high"], default: "high" },
    enhancePrompt: { type: "boolean", default: false },
  },
  icon: "higgsfield",
  order: 22,
  toPlatform: (plane) => ({
    path: "marketing-studio/image",
    body: {
      prompt: promptOf(plane),
      quality: plane.settings.quality,
      moderation: "auto",
      resolution: plane.settings.resolution,
      aspect_ratio: plane.settings.aspectRatio,
      enhance_prompt: plane.settings.enhancePrompt,
    },
  }),
}

export const adsStudio: ModelEntry = {
  id: "ads-studio",
  surface: "image",
  label: "Ads Studio",
  roles: { reference: 4 },
  requirePrompt: true,
  settings: {
    aspectRatio: { type: "enum", values: ["1:1", "4:5", "9:16", "16:9"], default: "1:1" },
  },
  icon: "higgsfield",
  order: 23,
  toPlatform: (plane) => ({
    path: "higgsfield/ads-studio/v1.0",
    body: {
      prompt: promptOf(plane),
      batch_size: 1,
      image_urls: urls(plane, "reference"),
      aspect_ratio: plane.settings.aspectRatio,
    },
  }),
}

export const soulStandard: ModelEntry = {
  id: "soul-standard",
  surface: "image",
  label: "Soul Standard",
  roles: {},
  requirePrompt: true,
  settings: {
    aspectRatio: { type: "enum", values: SOUL_ASPECT, default: "4:3" },
    resolution: { type: "enum", values: ["720p", "1080p"], default: "720p" },
    batchSize: { type: "enum", values: ["1", "4"], default: "1" },
    enhancePrompt: { type: "boolean", default: true },
  },
  icon: "higgsfield",
  order: 2,
  toPlatform: (plane) => ({
    path: "higgsfield-ai/soul/standard",
    body: {
      prompt: promptOf(plane),
      batch_size: Number(plane.settings.batchSize),
      resolution: plane.settings.resolution,
      aspect_ratio: plane.settings.aspectRatio,
      enhance_prompt: plane.settings.enhancePrompt,
    },
  }),
}

const models = [klingImage4, seedream5Pro, marketingStudioImage, adsStudio, soulStandard]
export default models
