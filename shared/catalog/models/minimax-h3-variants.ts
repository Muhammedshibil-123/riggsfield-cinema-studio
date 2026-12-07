import { t2v } from "../defaults"
import type { ModelEntry } from "../types"

const settings = {
  aspectRatio: { type: "enum", values: ["16:9", "9:16", "1:1"], default: "16:9" },
  resolution: { type: "enum", values: ["480P", "768P"], default: "768P" },
  duration: { type: "range", min: 4, max: 15, default: 5 },
} as const satisfies ModelEntry["settings"]

export const minimaxH3Lite: ModelEntry = {
  id: "minimax-h3-lite",
  surface: "video",
  label: "MiniMax H3 Lite",
  roles: { start: 1 },
  settings,
  paths: t2v("minimax/h3-lite/text-to-video"),
  icon: "minimax",
  order: 56,
}

export const minimaxH3Highspeed: ModelEntry = {
  id: "minimax-h3-highspeed",
  surface: "video",
  label: "MiniMax H3 Highspeed",
  roles: { start: 1 },
  settings,
  paths: t2v("minimax/h3-highspeed/text-to-video"),
  icon: "minimax",
  order: 57,
}

const models = [minimaxH3Lite, minimaxH3Highspeed]
export default models
