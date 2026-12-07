import type { ModelEntry } from "./types"

/**
 * Prices in US dollars.
 *
 * Higgsfield: the "List price" column of the Higgsfield pricing page. Most rows
 * read "from $X" (the cheapest mode); `exact: true` marks rows with one price.
 * Video rates are per second of output, image rates per image.
 *
 * Vivix: the W1.2 Mini pack, $9.90 for 3,300 credits, billed in credits per
 * second by speed.
 *
 * Google: Gemini API paid-tier standard prices (no free tier for these models).
 * Video is billed per token; the per-second figures are Google's effective rates.
 */
type Price = { usd: number; exact?: boolean }

const VIVIX_PACK_USD = 9.9
const VIVIX_PACK_CREDITS = 3300
export const VIVIX_USD_PER_CREDIT = VIVIX_PACK_USD / VIVIX_PACK_CREDITS

/** Credits per second for each Vivix speed (the model's `speed` setting). */
export const VIVIX_CREDITS_PER_SECOND: Record<string, number> = {
  Standard: 1.7,
  Auto: 3.0,
  Fast: 5.3,
  "Ultra Fast": 9.3,
}

const GOOGLE_VIDEO_PER_SECOND: Record<string, number> = {
  "360p": 0.023,
  "720p": 0.07,
  "1080p": 0.104,
  "4k": 0.209,
}

/** Per image by size; "" is a model with one fixed size. */
const GOOGLE_IMAGE_EACH: Record<string, Record<string, number>> = {
  "nano-banana-pro": { "1K": 0.134, "2K": 0.134, "4K": 0.24 },
  "nano-banana-2.1": { "1K": 0.0336, "2K": 0.0504, "4K": 0.113 },
  "nano-banana-2": { "512px": 0.045, "1K": 0.067, "2K": 0.101, "4K": 0.151 },
  "nano-banana-2-lite": { "": 0.0336 },
  "nano-banana": { "": 0.039 },
}

const VIDEO_PER_SECOND: Record<string, Price> = {
  "genjutsu-motion": { usd: 0.154 },
  "genjutsu-swap": { usd: 0.154 },
  "genjutsu-light-motion": { usd: 0.074 },
  "genjutsu-light-swap": { usd: 0.074 },
  "seedance-2.5": { usd: 0.118 },
  "seedance-2.5-edit": { usd: 0.118 },
  "seedance-2.5-extend": { usd: 0.118 },
  "seedance-2": { usd: 0.08 },
  "seedance-2-fast": { usd: 0.08 },
  "seedance-2-mini": { usd: 0.08 },
  "wan-3-prime": { usd: 0.051 },
  "wan-3": { usd: 0.038 },
  "wan-2.6": { usd: 0.075 },
  "wan-2.7": { usd: 0.075 },
  "kling-4-flash": { usd: 0.063 },
  "kling-4-flash-edit": { usd: 0.063 },
  "kling-4": { usd: 0.126 },
  "kling-4-edit": { usd: 0.126 },
  "kling-3-turbo": { usd: 0.071 },
  "kling-3-std": { usd: 0.071 },
  "kling-3-pro": { usd: 0.071 },
  "kling-3-4k": { usd: 0.071 },
  "kling-3-motion-std": { usd: 0.071 },
  "kling-3-motion-pro": { usd: 0.071 },
  "kling-2.6": { usd: 0.052 },
  "kling-2.5": { usd: 0.032 },
  "kling-o1": { usd: 0.063 },
  "kling-o3": { usd: 0.068 },
  "magi-2": { usd: 0.08, exact: true },
  "cinema-studio-4": { usd: 0.206 },
  "minimax-hailuo-2.3": { usd: 0.047 },
  "minimax-h3-highspeed": { usd: 0.04 },
  "minimax-h3-lite": { usd: 0.025 },
  "happy-horse-1": { usd: 0.14 },
  "happy-horse-1.1": { usd: 0.14 },
  "pixverse-6": { usd: 0.025 },
  "ltx-2.5-fast": { usd: 0.09 },
  "ltx-2.5-pro": { usd: 0.12 },
  "grok-imagine-video-1.5": { usd: 0.08 },
}

const IMAGE_EACH: Record<string, Price> = {
  "soul-2": { usd: 0.003 },
  "soul-cinema": { usd: 0.003 },
  "soul-standard": { usd: 0.094 },
  "z-image-turbo": { usd: 0.015, exact: true },
  "kling-image-4": { usd: 0.063 },
  "marketing-studio-image": { usd: 0.013 },
  "seedream-5-pro": { usd: 0.054 },
  "grok-imagine-2": { usd: 0.04 },
  "ads-studio": { usd: 0.084, exact: true },
  "ideogram-4": { usd: 0.03, exact: true },
  "qwen-image-3": { usd: 0.04 },
  "recraft-4.1": { usd: 0.035 },
}

export type CostEstimate = {
  usd: number
  /** False when the list price is a "from" (cheapest mode) price. */
  exact: boolean
  /** Video models with no duration setting are billed by input length: `usd` is per second. */
  perSecond: boolean
}

function settingValue(
  model: ModelEntry,
  settings: Record<string, unknown>,
  key: string
): unknown {
  const field = model.settings[key]
  if (!field) return undefined
  return settings[key] ?? field.default
}

/** Cost of `count` generations, or null when no price is listed for the model. */
export function estimateCost(
  model: ModelEntry,
  settings: Record<string, unknown>,
  count = 1
): CostEstimate | null {
  const runs = Math.max(1, count)
  const duration = settingValue(model, settings, "duration")
  const seconds = typeof duration === "number" ? duration : null

  if (model.provider === "vivix") {
    const speed = String(settingValue(model, settings, "speed") ?? "Standard")
    const perSecond =
      (VIVIX_CREDITS_PER_SECOND[speed] ?? VIVIX_CREDITS_PER_SECOND.Standard!) *
      VIVIX_USD_PER_CREDIT
    return seconds === null
      ? { usd: perSecond, exact: true, perSecond: true }
      : { usd: perSecond * seconds * runs, exact: true, perSecond: false }
  }

  if (model.provider === "google") {
    const resolution = String(
      settingValue(model, settings, "resolution") ?? ""
    )
    const usd =
      model.surface === "video"
        ? (GOOGLE_VIDEO_PER_SECOND[resolution] ?? 0) * (seconds ?? 0)
        : (GOOGLE_IMAGE_EACH[model.id]?.[resolution] ?? 0)
    return usd ? { usd: usd * runs, exact: true, perSecond: false } : null
  }

  if (model.surface === "video") {
    const price = VIDEO_PER_SECOND[model.id]
    if (!price) return null
    const exact = price.exact ?? false
    return seconds === null
      ? { usd: price.usd, exact, perSecond: true }
      : { usd: price.usd * seconds * runs, exact, perSecond: false }
  }

  const price = IMAGE_EACH[model.id]
  if (!price) return null
  const batch = Number(settingValue(model, settings, "batchSize") ?? 1)
  return {
    usd: price.usd * (Number.isFinite(batch) && batch > 0 ? batch : 1) * runs,
    exact: price.exact ?? false,
    perSecond: false,
  }
}
