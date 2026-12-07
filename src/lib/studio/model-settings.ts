import { create } from "zustand"

import { saveSetting } from "./user-settings"

type SettingsState = {
  /** Per-model setting values (duration, aspect ratio, ...), keyed by model id. */
  byModel: Record<string, Record<string, unknown>>
  set: (modelId: string, patch: Record<string, unknown>) => void
}

/** Saved in the account (`user_settings.model_settings`); Claude reads and
    changes the same values through the MCP tools. */
export const useSettings = create<SettingsState>()((set, get) => ({
  byModel: {},
  set: (modelId, patch) => {
    const current = get().byModel[modelId]
    if (current && Object.entries(patch).every(([key, value]) => Object.is(current[key], value))) return
    const byModel = { ...get().byModel, [modelId]: { ...current, ...patch } }
    set({ byModel })
    saveSetting("model_settings", byModel)
  },
}))

export function applyModelSettings(value: unknown): void {
  const byModel: Record<string, Record<string, unknown>> = {}
  if (value && typeof value === "object")
    for (const [id, settings] of Object.entries(value as Record<string, unknown>))
      if (settings && typeof settings === "object" && !Array.isArray(settings))
        byModel[id] = settings as Record<string, unknown>
  useSettings.setState({ byModel })
}
