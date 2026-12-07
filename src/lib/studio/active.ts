import { create } from "zustand"

import { defaultModel, getModel } from "@shared/catalog"
import type { Surface } from "@shared/catalog/types"

import { saveSetting } from "./user-settings"

/** Results one press of Generate produces. Models that do not carry a count of
    their own are submitted once per result — every unit is a real platform
    request — so the ceiling is deliberately small. */
export const MAX_BATCH = 4

type ActiveState = {
  surface: Surface
  model: string
  batch: number
  setModel: (id: string) => void
  setBatch: (count: number) => void
}

const save = (s: { surface: Surface; model: string; batch: number }) =>
  saveSetting("active", { surface: s.surface, model: s.model, batch: s.batch })

/** The picked model; saved in the account (`user_settings.active`). */
export const useActive = create<ActiveState>()((set, get) => ({
  surface: defaultModel()?.surface ?? "video",
  model: defaultModel()?.id ?? "",
  batch: 1,
  setModel: (id) => {
    const model = getModel(id)
    const state = get()
    if (state.model === model.id && state.surface === model.surface) return
    set({ model: model.id, surface: model.surface })
    save(get())
  },
  setBatch: (count) => {
    const batch = Math.min(MAX_BATCH, Math.max(1, Math.round(count)))
    if (get().batch === batch) return
    set({ batch })
    save(get())
  },
}))

export function applyActive(value: unknown): void {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>
  const fallback = defaultModel()
  let model = fallback
  if (typeof v.model === "string")
    try {
      model = getModel(v.model)
    } catch {
      /* a model that was removed from the catalog */
    }
  const batch = typeof v.batch === "number" ? Math.min(MAX_BATCH, Math.max(1, Math.round(v.batch))) : 1
  useActive.setState({
    model: model?.id ?? "",
    surface: model?.surface ?? "video",
    batch,
  })
}
