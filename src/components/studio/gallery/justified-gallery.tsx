import { useMemo } from "react"
import type { ReactNode } from "react"
import { Check, Loader2, Minus } from "lucide-react"

import {
  ScreenEmptyState,
  type ScreenEmptyStateContent,
} from "@/components/studio/screen-empty-state"
import { cn } from "@/lib/utils"

import { DensityControl } from "./density-control"
import { GalleryTile, type FeedHandlers } from "./gallery-tile"
import type { GalleryItem, LoadTier } from "./gallery-types"
import { useJustifiedGallery } from "./use-justified-gallery"
import { useReducedMotion } from "./use-reduced-motion"

/**
 * JustifiedGallery — the virtualized justified-masonry feed. The engine owns
 * layout + windowing math; this renders only the visible rows as absolutely
 * positioned tiles over a fixed-height sizer.
 */
export interface JustifiedGalleryProps extends FeedHandlers {
  items: GalleryItem[]
  title?: ReactNode
  /** Split into day sections (items carry groupId / groupLabel). */
  grouped?: boolean
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void | Promise<unknown>
  emptyState: ScreenEmptyStateContent
  /** Extra header content (filters) beside the title. */
  toolbar?: ReactNode
  /** Content above the feed, e.g. a selection bar. */
  before?: ReactNode
  /** Controlled card size; when set, the inline size slider is hidden. */
  density?: number
  /** Select or clear every item of one day section. */
  onSelectGroup?: (items: GalleryItem[], select: boolean) => void
}

export function JustifiedGallery({
  items,
  title = "Your generations",
  grouped = false,
  hasMore,
  loadingMore,
  onLoadMore,
  emptyState,
  toolbar,
  before,
  density,
  onSelectGroup,
  ...handlers
}: JustifiedGalleryProps) {
  const reducedMotion = useReducedMotion()
  const { viewportRef, ...gallery } = useJustifiedGallery(items, grouped, {
    hasMore,
    loadingMore,
    onLoadMore,
    density,
  })
  const viewBottom = gallery.scrollTop + gallery.viewportHeight
  const byGroup = useMemo(() => {
    const map = new Map<string, GalleryItem[]>()
    for (const item of items)
      map.set(item.groupId, [...(map.get(item.groupId) ?? []), item])
    return map
  }, [items])
  const selected = handlers.selectedIds

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-0.5">
        <div className="flex min-w-0 items-center gap-2">
          {title != null ? (
            <h1 className="min-w-0 text-base font-semibold">{title}</h1>
          ) : null}
          {gallery.loadingMore ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" /> Loading
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          {density === undefined ? (
            <DensityControl
              value={gallery.density}
              onChange={gallery.setDensity}
            />
          ) : null}
        </div>
      </header>
      {before}

      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1 overflow-y-auto [overscroll-behavior:contain]"
      >
        {gallery.itemCount === 0 ? (
          <ScreenEmptyState className="h-full" {...emptyState} />
        ) : (
          <div
            className="relative w-full"
            style={{ height: gallery.layout.totalHeight }}
          >
            {gallery.visibleRows.map((row) => {
              if (row.type === "header") {
                const groupItems = byGroup.get(row.key.slice(2)) ?? []
                const picked = groupItems.filter((i) => selected?.has(i.id))
                const all =
                  groupItems.length > 0 && picked.length === groupItems.length
                const some = picked.length > 0 && !all
                return (
                  <div
                    key={row.key}
                    className="group/day absolute inset-x-0 flex items-end gap-2 px-0.5 pb-2.5"
                    style={{ top: row.y, height: row.height }}
                  >
                    {onSelectGroup ? (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={some ? "mixed" : all}
                        aria-label={`Select everything from ${row.label}`}
                        className={cn(
                          "flex size-4 items-center justify-center rounded border transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          all || some
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-white/25 text-transparent hover:border-white/60"
                        )}
                        onClick={() => onSelectGroup(groupItems, !all)}
                      >
                        {some ? (
                          <Minus className="size-3" strokeWidth={3} />
                        ) : (
                          <Check className="size-3" strokeWidth={3} />
                        )}
                      </button>
                    ) : null}
                    <h3 className="text-sm font-medium text-foreground/90">
                      {row.label}
                    </h3>
                  </div>
                )
              }
              const visible =
                row.y < viewBottom && row.y + row.height > gallery.scrollTop
              const tier: LoadTier = visible ? "full" : "near"
              return row.tiles!.map((rect) => (
                <GalleryTile
                  key={rect.item.id}
                  item={rect.item}
                  rect={rect}
                  top={row.y}
                  tier={tier}
                  reducedMotion={reducedMotion}
                  {...handlers}
                />
              ))
            })}
          </div>
        )}
      </div>
    </div>
  )
}
