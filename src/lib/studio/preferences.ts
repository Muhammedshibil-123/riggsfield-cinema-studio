import { create } from "zustand"

import { saveSetting } from "./user-settings"

export type Currency = "INR" | "USD"

export const DEFAULT_INR_PER_USD = 88

export type FeedLayout = "masonry" | "square"

/** Gallery "View" menu: layout, date sections, card size (0 = smallest). */
export type FeedView = {
  layout: FeedLayout
  splitByDate: boolean
  cardSize: number
}

export const DEFAULT_FEED_VIEW: FeedView = {
  layout: "masonry",
  splitByDate: true,
  cardSize: 1,
}

type Preferences = { currency: Currency; inrPerUsd: number; feedView: FeedView }

type PreferencesState = Preferences & {
  setCurrency: (currency: Currency) => void
  setInrPerUsd: (rate: number) => void
  setFeedView: (patch: Partial<FeedView>) => void
}

const DEFAULTS: Preferences = {
  currency: "INR",
  inrPerUsd: DEFAULT_INR_PER_USD,
  feedView: DEFAULT_FEED_VIEW,
}

/** Saved in the account (`user_settings.preferences`), so every device shares them. */
export const usePreferences = create<PreferencesState>()((set, get) => {
  const save = () => {
    const { currency, inrPerUsd, feedView } = get()
    saveSetting("preferences", { currency, inrPerUsd, feedView })
  }
  return {
    ...DEFAULTS,
    setFeedView: (patch) => {
      set((s) => ({ feedView: { ...DEFAULT_FEED_VIEW, ...s.feedView, ...patch } }))
      save()
    },
    setCurrency: (currency) => {
      set({ currency })
      save()
    },
    setInrPerUsd: (rate) => {
      set({ inrPerUsd: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_INR_PER_USD })
      save()
    },
  }
})

/** Applies the saved column (from the database), ignoring anything malformed. */
export function applyPreferences(value: unknown): void {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>
  const feed = (v.feedView && typeof v.feedView === "object" ? v.feedView : {}) as Record<string, unknown>
  usePreferences.setState({
    currency: v.currency === "USD" ? "USD" : "INR",
    inrPerUsd: typeof v.inrPerUsd === "number" && v.inrPerUsd > 0 ? v.inrPerUsd : DEFAULT_INR_PER_USD,
    feedView: {
      layout: feed.layout === "square" ? "square" : "masonry",
      splitByDate: typeof feed.splitByDate === "boolean" ? feed.splitByDate : true,
      cardSize:
        typeof feed.cardSize === "number" && Number.isFinite(feed.cardSize)
          ? feed.cardSize
          : DEFAULT_FEED_VIEW.cardSize,
    },
  })
}

export function formatMoney(usd: number, currency: Currency, inrPerUsd: number): string {
  if (currency === "INR") {
    const inr = usd * inrPerUsd
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: inr < 100 ? 2 : 0,
    }).format(inr)
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: usd < 10 ? 2 : 1,
  }).format(usd)
}
