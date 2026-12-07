import { getModel, MODELS, parseSettings, type ModelEntry } from "@shared/catalog"
import { estimateCost } from "@shared/catalog/pricing"

import { HttpError } from "../../lib/errors"
import { s } from "../schema"
import { defineTool } from "../types"

export function modelOrThrow(id: string): ModelEntry {
  try {
    return getModel(id)
  } catch {
    throw new HttpError(400, `Unknown model "${id}". Call list_models to see the ids.`)
  }
}

function describeSettings(model: ModelEntry) {
  return Object.fromEntries(
    Object.entries(model.settings).map(([key, field]) => [
      key,
      field.type === "enum"
        ? { type: "choice", options: field.values, default: field.default }
        : field.type === "range"
          ? { type: "number", min: field.min, max: field.max, ...(field.step ? { step: field.step } : {}), default: field.default }
          : { type: "on/off", default: field.default },
    ])
  )
}

function price(model: ModelEntry, settings: Record<string, unknown> = {}, count = 1) {
  try {
    const estimate = estimateCost(model, parseSettings(model, settings), count)
    if (!estimate) return null
    return {
      usd: Number(estimate.usd.toFixed(4)),
      per_second: estimate.perSecond,
      exact: estimate.exact,
    }
  } catch {
    return null
  }
}

export const modelTools = [
  defineTool<{ type?: "image" | "video"; provider?: string }>({
    name: "list_models",
    title: "List models",
    description:
      "List every image and video model the studio can run, with its id, provider (which API key it needs) and accepted media. Use the id in generate.",
    inputSchema: s.object({
      type: s.enum("Only image or only video models.", ["image", "video"]),
      provider: s.enum("Only models run by this provider.", ["higgsfield", "vivix", "google"]),
    }),
    annotations: { readOnlyHint: true },
    async run(_ctx, args) {
      const models = MODELS.filter(
        (m) =>
          (!args.type || m.surface === args.type) &&
          (!args.provider || (m.provider ?? "higgsfield") === args.provider)
      )
      return {
        count: models.length,
        models: models.map((m) => ({
          id: m.id,
          label: m.label,
          type: m.surface,
          provider: m.provider ?? "higgsfield",
          media_slots: m.roles,
          setting_names: Object.keys(m.settings),
          ...(m.provider === "google" ? { note: "Runs only from the website, not from Claude." } : {}),
        })),
      }
    },
  }),

  defineTool<{ model_id: string }>({
    name: "get_model",
    title: "Get model details",
    description:
      "Every setting of one model with its options and default, its media slots (start/end frame, reference, video, audio) and the default price.",
    inputSchema: s.object({ model_id: s.string("Model id from list_models.") }, ["model_id"]),
    annotations: { readOnlyHint: true },
    async run(_ctx, args) {
      const m = modelOrThrow(args.model_id)
      return {
        id: m.id,
        label: m.label,
        type: m.surface,
        provider: m.provider ?? "higgsfield",
        prompt_required: Boolean(m.requirePrompt),
        media_slots: m.roles,
        ...(m.requiredRoles?.length ? { required_media: m.requiredRoles } : {}),
        ...(m.mediaModes
          ? { media_modes: m.mediaModes.map((mode) => ({ id: mode.id, label: mode.label, slots: mode.roles })) }
          : {}),
        settings: describeSettings(m),
        default_price: price(m),
      }
    },
  }),

  defineTool<{ model_id: string; settings?: Record<string, unknown>; count?: number }>({
    name: "estimate_cost",
    title: "Estimate cost",
    description: "Estimated price in USD for a generation before running it. Charged to the user's own provider account.",
    inputSchema: s.object(
      {
        model_id: s.string("Model id."),
        settings: { type: "object", properties: {}, description: "Settings to price, e.g. {\"duration\": 10}." },
        count: s.int("How many results.", 1, 4),
      },
      ["model_id"]
    ),
    annotations: { readOnlyHint: true },
    async run(_ctx, args) {
      const m = modelOrThrow(args.model_id)
      return { model: m.id, estimate: price(m, args.settings ?? {}, args.count ?? 1) ?? "No price known for this model." }
    },
  }),
]
