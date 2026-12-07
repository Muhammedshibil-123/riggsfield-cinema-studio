import { HttpError } from "../../lib/errors"
import { keyStatus } from "../../services/keys"
import { checkModelSettings, getSettings, saveSettings } from "../../services/library"
import { s } from "../schema"
import { defineTool } from "../types"
import { modelOrThrow } from "./models"

type Preferences = {
  currency?: "INR" | "USD"
  inrPerUsd?: number
  feedView?: { layout?: "masonry" | "square"; splitByDate?: boolean; cardSize?: number }
}

export const settingsTools = [
  defineTool<Record<string, never>>({
    name: "get_account",
    title: "Account and keys",
    description:
      "Which provider API keys the user has saved (only the last 4 characters are shown) and the website address. Keys are added on the website, never through Claude.",
    inputSchema: s.object({}),
    annotations: { readOnlyHint: true },
    async run(ctx) {
      const { status, hints } = await keyStatus(ctx.env, ctx.userId)
      return {
        keys: Object.fromEntries(
          Object.entries(status).map(([provider, saved]) => [
            provider,
            saved ? `saved (…${hints[provider as keyof typeof hints]})` : "not saved",
          ])
        ),
        website: ctx.origin,
        add_keys_at: `${ctx.origin} → Settings → API keys`,
      }
    },
  }),

  defineTool<Record<string, never>>({
    name: "get_settings",
    title: "Get settings",
    description:
      "The user's studio settings: currency, gallery view, the selected model, and saved default settings per model.",
    inputSchema: s.object({}),
    annotations: { readOnlyHint: true },
    async run(ctx) {
      const settings = await getSettings(ctx.env, ctx.userId)
      return {
        preferences: settings.preferences,
        selected_model: settings.active,
        model_defaults: settings.model_settings,
        favorites: settings.favorites.length,
      }
    },
  }),

  defineTool<{
    currency?: "INR" | "USD"
    inr_per_usd?: number
    feed_layout?: "masonry" | "square"
    split_by_date?: boolean
    card_size?: number
  }>({
    name: "update_preferences",
    title: "Update preferences",
    description: "Change how the website shows prices and the gallery. Only the fields given change.",
    inputSchema: s.object({
      currency: s.enum("Price currency.", ["INR", "USD"]),
      inr_per_usd: s.number("Rupees per US dollar for INR prices.", 1, 1000),
      feed_layout: s.enum("Gallery layout.", ["masonry", "square"]),
      split_by_date: s.bool("Group the gallery by day."),
      card_size: s.int("Gallery card size, 0 = smallest.", 0, 4),
    }),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      const current = (await getSettings(ctx.env, ctx.userId)).preferences as Preferences
      const next: Preferences = {
        ...current,
        ...(args.currency ? { currency: args.currency } : {}),
        ...(args.inr_per_usd ? { inrPerUsd: args.inr_per_usd } : {}),
        feedView: {
          ...current.feedView,
          ...(args.feed_layout ? { layout: args.feed_layout } : {}),
          ...(args.split_by_date !== undefined ? { splitByDate: args.split_by_date } : {}),
          ...(args.card_size !== undefined ? { cardSize: args.card_size } : {}),
        },
      }
      const saved = await saveSettings(ctx.env, ctx.userId, { preferences: next })
      return { preferences: saved.preferences }
    },
  }),

  defineTool<{ model_id: string; settings: Record<string, unknown>; replace?: boolean }>({
    name: "set_model_defaults",
    title: "Set model defaults",
    description:
      "Save default settings for a model (e.g. always 9:16, 10 seconds). The website's controls and generate both use them.",
    inputSchema: s.object(
      {
        model_id: s.string("Model id."),
        settings: { type: "object", properties: {}, description: "Settings to save. See get_model." },
        replace: s.bool("true = forget the other saved settings for this model."),
      },
      ["model_id", "settings"]
    ),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      const { model, settings } = checkModelSettings(args.model_id, args.settings)
      const current = await getSettings(ctx.env, ctx.userId)
      const merged = args.replace ? settings : { ...current.model_settings[model.id], ...settings }
      const saved = await saveSettings(ctx.env, ctx.userId, {
        model_settings: { ...current.model_settings, [model.id]: merged },
      })
      return { model: model.id, defaults: saved.model_settings[model.id] }
    },
  }),

  defineTool<{ model_id: string; batch?: number }>({
    name: "set_active_model",
    title: "Select model on the website",
    description: "Choose which model is selected in the website's prompt box, and how many results one Generate press makes.",
    inputSchema: s.object(
      {
        model_id: s.string("Model id."),
        batch: s.int("Results per press, 1-4.", 1, 4),
      },
      ["model_id"]
    ),
    annotations: { idempotentHint: true },
    async run(ctx, args) {
      const model = modelOrThrow(args.model_id)
      const current = await getSettings(ctx.env, ctx.userId)
      const active = {
        ...current.active,
        surface: model.surface,
        model: model.id,
        ...(args.batch ? { batch: args.batch } : {}),
      }
      if (typeof active.batch === "number" && (active.batch < 1 || active.batch > 4))
        throw new HttpError(400, "batch must be 1-4")
      await saveSettings(ctx.env, ctx.userId, { active })
      return { selected: active }
    },
  }),
]
