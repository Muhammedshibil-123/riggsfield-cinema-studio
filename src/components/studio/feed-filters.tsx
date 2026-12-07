import type { ReactNode } from "react"
import { Popover } from "@base-ui/react/popover"
import {
  ArrowDownUp,
  CalendarDays,
  Check,
  CircleOff,
  Grid2x2,
  Heart,
  LayoutGrid,
  LayoutDashboard,
  ListFilter,
  Search,
  Shapes,
  Sparkles,
  X,
} from "lucide-react"

import type { GalleryItem } from "@/components/studio/gallery/gallery-types"
import { DENSITY_ROW_HEIGHTS } from "@/components/studio/gallery/use-justified-gallery"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import type { FeedView } from "@/lib/studio/preferences"
import { cn } from "@/lib/utils"

export type DateRange = "any" | "today" | "7d" | "30d"

export type FeedFilterState = {
  type: "all" | "image" | "video"
  model: string
  query: string
  sort: "newest" | "oldest"
  date: DateRange
  hideFailed: boolean
  /** Only favorites. */
  liked: boolean
}

export const DEFAULT_FILTERS: FeedFilterState = {
  type: "all",
  model: "all",
  query: "",
  sort: "newest",
  date: "any",
  hideFailed: false,
  liked: false,
}

/** Number of active filters (sort order doesn't count). */
export function activeFilterCount(filters: FeedFilterState): number {
  return [
    filters.type !== "all",
    filters.model !== "all",
    filters.query.trim() !== "",
    filters.date !== "any",
    filters.hideFailed,
    filters.liked,
  ].filter(Boolean).length
}

export function isFiltering(filters: FeedFilterState): boolean {
  return activeFilterCount(filters) > 0
}

const DAY = 86_400_000

function since(range: DateRange, now: number): number {
  if (range === "any") return 0
  if (range === "today") {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    return start.getTime()
  }
  return now - (range === "7d" ? 7 : 30) * DAY
}

export function applyFilters(
  items: GalleryItem[],
  filters: FeedFilterState,
  favoriteIds: ReadonlySet<string> = new Set(),
  now = Date.now()
): GalleryItem[] {
  const q = filters.query.trim().toLowerCase()
  const from = since(filters.date, now)
  const out = items.filter(
    (item) =>
      (filters.type === "all" || item.kind === filters.type) &&
      (filters.model === "all" || item.modelLabel === filters.model) &&
      (!filters.hideFailed || item.status !== "failed") &&
      (!filters.liked || favoriteIds.has(item.id)) &&
      item.createdAt >= from &&
      (!q ||
        item.prompt.toLowerCase().includes(q) ||
        item.modelLabel.toLowerCase().includes(q))
  )
  return filters.sort === "oldest"
    ? [...out].sort((a, b) => a.createdAt - b.createdAt)
    : [...out].sort((a, b) => b.createdAt - a.createdAt)
}

/* ── Shared bits ──────────────────────────────────────────────────────────── */

export const toolbarButton =
  "flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-white/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[popup-open]:bg-white/10 data-[popup-open]:text-foreground"

function Panel({
  trigger,
  children,
  label,
}: {
  trigger: ReactNode
  children: ReactNode
  label: string
}) {
  return (
    <Popover.Root>
      <Popover.Trigger className={toolbarButton} aria-label={label}>
        {trigger}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="end"
          sideOffset={6}
          className="isolate z-q-dropdown outline-none"
        >
          <Popover.Popup className="q-dropdown-content flex max-h-(--available-height) w-72 flex-col gap-0.5 overflow-y-auto p-1.5 outline-none">
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
      {children}
    </span>
  )
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        checked ? "bg-primary" : "bg-white/15"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform",
          checked && "translate-x-4"
        )}
      />
    </button>
  )
}

function Row({
  icon,
  label,
  children,
  onClick,
  active,
}: {
  icon: ReactNode
  label: string
  children?: ReactNode
  onClick?: () => void
  active?: boolean
}) {
  const body = (
    <>
      <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {children}
    </>
  )
  const cls =
    "flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 text-sm text-foreground"
  return onClick ? (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        cls,
        "hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      )}
      onClick={onClick}
    >
      {body}
      {active ? <Check className="size-4 text-primary" /> : null}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function Chips<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-wrap gap-1 px-2 pb-1"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-7 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            value === o.value
              ? "bg-white/15 text-foreground"
              : "text-muted-foreground hover:bg-white/8 hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* ── Filter ───────────────────────────────────────────────────────────────── */

export function FilterMenu({
  value,
  onChange,
  models,
}: {
  value: FeedFilterState
  onChange: (next: FeedFilterState) => void
  models: string[]
}) {
  const set = (patch: Partial<FeedFilterState>) =>
    onChange({ ...value, ...patch })
  const count = activeFilterCount(value)
  return (
    <Panel
      label={count ? `Filter, ${count} active` : "Filter"}
      trigger={
        <>
          <ListFilter className="size-4" />
          Filter
          {count ? (
            <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              {count}
            </span>
          ) : null}
        </>
      }
    >
      <div className="relative px-1 pt-1 pb-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={value.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder="Search prompts"
          aria-label="Search prompts"
          className="h-8 w-full rounded-md border border-white/10 bg-white/5 pr-7 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
        {value.query ? (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => set({ query: "" })}
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      <SectionLabel>Type</SectionLabel>
      <Row icon={<Shapes />} label="Media">
        <Chips
          label="Media type"
          value={value.type}
          onChange={(type) => set({ type })}
          options={[
            { value: "all", label: "All" },
            { value: "image", label: "Images" },
            { value: "video", label: "Videos" },
          ]}
        />
      </Row>
      <Row icon={<Sparkles />} label="Model">
        <Select
          value={value.model}
          onValueChange={(v) => v != null && set({ model: String(v) })}
        >
          <SelectTrigger
            size="sm"
            className="w-auto max-w-36 min-w-24"
            aria-label="Model"
          >
            <SelectValue>
              {() => (value.model === "all" ? "All models" : value.model)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent variant="picker" surface="solid" align="end">
            <SelectItem value="all">All models</SelectItem>
            {models.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>
      <Row icon={<CalendarDays />} label="Date range" />
      <Chips
        label="Date range"
        value={value.date}
        onChange={(date) => set({ date })}
        options={[
          { value: "any", label: "Any time" },
          { value: "today", label: "Today" },
          { value: "7d", label: "Last 7 days" },
          { value: "30d", label: "Last 30 days" },
        ]}
      />
      <Row icon={<CircleOff />} label="Hide failed">
        <Switch
          label="Hide failed"
          checked={value.hideFailed}
          onChange={(hideFailed) => set({ hideFailed })}
        />
      </Row>

      <SectionLabel>Activity</SectionLabel>
      <Row
        icon={<Heart />}
        label="Liked"
        active={value.liked}
        onClick={() => set({ liked: !value.liked })}
      />

      <SectionLabel>Sort</SectionLabel>
      <Row icon={<ArrowDownUp />} label="Order">
        <Chips
          label="Sort order"
          value={value.sort}
          onChange={(sort) => set({ sort })}
          options={[
            { value: "newest", label: "Newest" },
            { value: "oldest", label: "Oldest" },
          ]}
        />
      </Row>

      {count ? (
        <button
          type="button"
          className="mt-1 h-8 rounded-md text-sm text-muted-foreground hover:bg-white/8 hover:text-foreground"
          onClick={() => onChange({ ...DEFAULT_FILTERS, sort: value.sort })}
        >
          Clear filters
        </button>
      ) : null}
    </Panel>
  )
}

/* ── View ─────────────────────────────────────────────────────────────────── */

export function ViewMenu({
  value,
  onChange,
}: {
  value: FeedView
  onChange: (patch: Partial<FeedView>) => void
}) {
  return (
    <Panel
      label="View"
      trigger={
        <>
          <LayoutGrid className="size-4" />
          View
        </>
      }
    >
      <SectionLabel>Layout</SectionLabel>
      <Row
        icon={<Grid2x2 />}
        label="Square"
        active={value.layout === "square"}
        onClick={() => onChange({ layout: "square" })}
      />
      <Row
        icon={<LayoutDashboard />}
        label="Masonry"
        active={value.layout === "masonry"}
        onClick={() => onChange({ layout: "masonry" })}
      />
      <div className="my-1 h-px bg-white/8" />
      <Row icon={<CalendarDays />} label="Split by date">
        <Switch
          label="Split by date"
          checked={value.splitByDate}
          onChange={(splitByDate) => onChange({ splitByDate })}
        />
      </Row>
      <SectionLabel>Card size</SectionLabel>
      <div className="px-2 pt-1 pb-2">
        <Slider
          aria-label="Card size"
          min={0}
          max={DENSITY_ROW_HEIGHTS.length - 1}
          step={1}
          value={[value.cardSize]}
          onValueChange={(v) =>
            onChange({ cardSize: Array.isArray(v) ? v[0]! : v })
          }
        />
      </div>
    </Panel>
  )
}
