import { create } from "zustand"

import { saveSetting } from "./user-settings"

type FavoritesState = {
  /** Gallery item ids (one per result image or video). */
  ids: string[]
  toggle: (id: string) => void
}

/** Saved in the account (`user_settings.favorites`). */
export const useFavorites = create<FavoritesState>()((set, get) => ({
  ids: [],
  toggle: (id) => {
    const ids = get().ids
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids]
    set({ ids: next })
    saveSetting("favorites", next)
  },
}))

export function applyFavorites(value: unknown): void {
  useFavorites.setState({
    ids: Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [],
  })
}
