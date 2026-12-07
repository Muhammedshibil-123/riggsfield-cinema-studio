import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react"
import { Popover } from "@base-ui/react/popover"
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Gem,
  RectangleHorizontal,
  Search,
  Volume2,
  VolumeX,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Slider } from "@/components/ui/slider"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { ModelEntry } from "@shared/catalog"
import type { SettingField } from "@shared/catalog/types"
import { cn } from "@/lib/utils"

import { PromptBox } from "./prompt-box"

/* ── shared popover shell ──────────────────────────────────────────────────── */

const popupClass =
  "q-dropdown-content flex max-w-(--available-width) max-h-(--available-height) flex-col overflow-y-auto p-1.5 outline-none"

/** A dock chip that opens a popover, with a hover tooltip naming the setting. */
export function ChipPopover({
  tooltip,
  trigger,
  children,
  className,
  open,
  onOpenChange,
}: {
  tooltip: string
  trigger: ReactElement
  children: ReactNode
  className?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger render={<Popover.Trigger render={trigger} />} />
        <TooltipContent side="top" sideOffset={8}>
          {tooltip}
        </TooltipContent>
      </Tooltip>
      <Popover.Portal>
        <Popover.Positioner
          side="top"
          align="start"
          sideOffset={10}
          collisionPadding={16}
          className="isolate z-q-dropdown outline-none"
        >
          <Popover.Popup className={cn(popupClass, className)}>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** A tooltip around any chip (for chips that are not popovers). */
export function ChipTooltip({
  tooltip,
  children,
}: {
  tooltip: string
  children: ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="top" sideOffset={8}>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <span className="px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
      {children}
    </span>
  )
}

function OptionRow({
  selected,
  onClick,
  icon,
  label,
  description,
}: {
  selected: boolean
  onClick: () => void
  icon?: ReactNode
  label: ReactNode
  description?: ReactNode
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-foreground hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        selected && "bg-white/6"
      )}
    >
      {icon != null ? (
        <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-4">
          {icon}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        {description != null ? (
          <span className="text-xs text-muted-foreground">{description}</span>
        ) : null}
      </span>
      {selected ? <Check className="size-4 shrink-0 text-primary" /> : null}
    </button>
  )
}

/* ── setting helpers ───────────────────────────────────────────────────────── */

export function enumValue(
  field: SettingField | undefined,
  value: unknown
): string | undefined {
  if (field?.type !== "enum") return undefined
  return typeof value === "string" && field.values.includes(value)
    ? value
    : field.default
}

function numberValue(field: SettingField, value: unknown): number {
  if (field.type !== "range") return 0
  return typeof value === "number" ? value : field.default
}

function boolValue(field: SettingField, value: unknown): boolean {
  if (field.type !== "boolean") return false
  return typeof value === "boolean" ? value : field.default
}

/** A small rectangle drawn at the option's aspect ratio. */
function RatioGlyph({ ratio }: { ratio: string }) {
  const [w, h] = ratio.split(":").map(Number)
  if (!w || !h) return <RectangleHorizontal />
  const scale = 14 / Math.max(w, h)
  return (
    <span
      aria-hidden
      className="block rounded-[2px] border-[1.5px] border-current"
      style={{ width: Math.max(4, w * scale), height: Math.max(4, h * scale) }}
    />
  )
}

/* ── Aspect ratio + Quality (one chip, two columns) ────────────────────────── */

export function AspectQualityChip({
  model,
  aspectKey,
  qualityKey,
  settings,
  onSettingChange,
}: {
  model: ModelEntry
  aspectKey?: string
  qualityKey?: string
  settings: Record<string, unknown>
  onSettingChange: (key: string, value: unknown) => void
}) {
  const aspectField = aspectKey ? model.settings[aspectKey] : undefined
  const qualityField = qualityKey ? model.settings[qualityKey] : undefined
  const aspect = enumValue(aspectField, aspectKey && settings[aspectKey])
  const quality = enumValue(qualityField, qualityKey && settings[qualityKey])
  if (aspect == null && quality == null) return null
  const tooltip =
    aspect != null && quality != null
      ? "Aspect ratio · Quality"
      : aspect != null
        ? "Aspect ratio"
        : "Quality"
  return (
    <ChipPopover
      tooltip={tooltip}
      className={aspect != null && quality != null ? "w-80" : "w-44"}
      trigger={
        <PromptBox.Pill
          aria-label={tooltip}
          start={
            aspect != null ? <RatioGlyph ratio={aspect} /> : <Gem />
          }
        >
          {[aspect, quality].filter(Boolean).join(" · ")}
        </PromptBox.Pill>
      }
    >
      <div className="flex gap-1.5">
        {aspectField?.type === "enum" && aspectKey ? (
          <div className="flex min-w-0 flex-1 flex-col" role="listbox" aria-label="Aspect ratio">
            <Heading>Aspect ratio</Heading>
            {aspectField.values.map((value) => (
              <OptionRow
                key={value}
                selected={value === aspect}
                icon={<RatioGlyph ratio={value} />}
                label={value}
                onClick={() => onSettingChange(aspectKey, value)}
              />
            ))}
          </div>
        ) : null}
        {aspectField && qualityField ? (
          <div className="w-px shrink-0 bg-white/8" aria-hidden />
        ) : null}
        {qualityField?.type === "enum" && qualityKey ? (
          <div className="flex min-w-0 flex-1 flex-col" role="listbox" aria-label="Quality">
            <Heading>Quality</Heading>
            {qualityField.values.map((value) => (
              <OptionRow
                key={value}
                selected={value === quality}
                icon={<Gem />}
                label={value}
                onClick={() => onSettingChange(qualityKey, value)}
              />
            ))}
          </div>
        ) : null}
      </div>
    </ChipPopover>
  )
}

/* ── Duration (slider popover) ─────────────────────────────────────────────── */

export function DurationChip({
  field,
  value,
  onChange,
}: {
  field: SettingField
  value: unknown
  onChange: (value: number) => void
}) {
  if (field.type !== "range") return null
  const current = numberValue(field, value)
  return (
    <ChipPopover
      tooltip="Duration"
      className="w-72 p-3"
      trigger={
        <PromptBox.Pill aria-label="Duration" start={<Clock />}>
          {current}s
        </PromptBox.Pill>
      }
    >
      <div className="flex items-center justify-between pb-3">
        <span className="text-sm text-muted-foreground">Duration</span>
        <span className="text-sm font-semibold tabular-nums">{current}s</span>
      </div>
      <Slider
        aria-label="Duration"
        min={field.min}
        max={field.max}
        step={field.step ?? 1}
        value={[current]}
        onValueChange={(next) =>
          onChange(Array.isArray(next) ? (next[0] as number) : (next as number))
        }
      />
      <div className="flex justify-between pt-2 text-xs text-muted-foreground tabular-nums">
        <span>{field.min}s</span>
        <span>{field.max}s</span>
      </div>
    </ChipPopover>
  )
}

/* ── Enum option popover with per-option descriptions ──────────────────────── */

const OPTION_TEXT: Record<string, Record<string, { label?: string; description: string }>> = {
  bitrateMode: {
    high: { label: "High", description: "Less compression · larger size" },
    standard: {
      label: "Standard",
      description: "More compression · smaller size",
    },
  },
  speed: {
    fast: { label: "Fast", description: "Quicker result · lower detail" },
    standard: { label: "Standard", description: "Balanced speed and detail" },
    quality: { label: "Quality", description: "Slower · best detail" },
  },
}

export function OptionChip({
  settingKey,
  title,
  field,
  value,
  icon,
  format,
  onChange,
}: {
  settingKey: string
  title: string
  field: SettingField
  value: unknown
  icon: ReactNode
  format?: (value: string) => string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  if (field.type !== "enum") return null
  const current = enumValue(field, value) ?? field.default
  const text = OPTION_TEXT[settingKey] ?? {}
  const label = (v: string) =>
    text[v]?.label ?? (format ? format(v) : v.charAt(0).toUpperCase() + v.slice(1))
  return (
    <ChipPopover
      tooltip={title}
      className="w-64"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <PromptBox.Pill aria-label={title} start={icon}>
          {label(current)}
        </PromptBox.Pill>
      }
    >
      <Heading>{title}</Heading>
      <div role="listbox" aria-label={title} className="flex flex-col">
        {field.values.map((v) => (
          <OptionRow
            key={v}
            selected={v === current}
            label={label(v)}
            description={text[v]?.description}
            onClick={() => {
              onChange(v)
              setOpen(false)
            }}
          />
        ))}
      </div>
    </ChipPopover>
  )
}

/* ── Sound toggle with "turn off" confirmation ─────────────────────────────── */

export function SoundChip({
  field,
  value,
  onChange,
}: {
  field: SettingField
  value: unknown
  onChange: (on: boolean) => void
}) {
  const [confirming, setConfirming] = useState(false)
  if (field.type !== "boolean") return null
  const on = boolValue(field, value)
  return (
    <>
      <ChipTooltip tooltip={on ? "Sound on" : "Sound off"}>
        <PromptBox.Pill
          iconOnly
          aria-label={on ? "Sound on. Turn off" : "Sound off. Turn on"}
          aria-pressed={on}
          className={on ? "" : "text-q-text-secondary"}
          start={on ? <Volume2 /> : <VolumeX />}
          onClick={() => (on ? setConfirming(true) : onChange(true))}
        />
      </ChipTooltip>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent size="xs">
          <DialogHeader>
            <DialogTitle>Turn sound off?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-q-body-sm-regular text-q-text-secondary">
              This generation will be created without generated audio.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                onChange(false)
                setConfirming(false)
              }}
            >
              Turn off
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/* ── Model picker: search, brand groups, capability chips ──────────────────── */

const BRAND: Record<string, string> = {
  google: "Google",
  higgsfield: "Higgsfield",
  seedance: "ByteDance",
  kling: "Kling",
  flux: "FLUX",
  grok: "Grok",
  "happy-horse": "Happy Horse",
  ideogram: "Ideogram",
  ltx: "LTX",
  minimax: "MiniMax",
  pixverse: "PixVerse",
  qwen: "Qwen",
  recraft: "Recraft",
  vivix: "Vivix",
  wan: "Wan",
  "z-image": "Z-Image",
}

export function ModelGlyph({ model }: { model: ModelEntry }) {
  return model.icon ? (
    <img
      src={`/model-icons/${model.icon}.svg`}
      alt=""
      className="size-4 brightness-0 invert"
    />
  ) : (
    <Clapperboard className="size-4" />
  )
}

/** Short facts about a model, from its catalog entry only. */
export function modelFacts(model: ModelEntry): string[] {
  const facts: string[] = []
  const q = model.settings.resolution ?? model.settings.quality
  if (q?.type === "enum" && q.values.length)
    facts.push(q.values[q.values.length - 1])
  const d = model.settings.duration
  if (d?.type === "range") facts.push(`${d.min}–${d.max}s`)
  else if (d?.type === "enum" && d.values.length)
    facts.push(`${d.values[0]}–${d.values[d.values.length - 1]}s`)
  if (model.requiredRoles?.includes("source"))
    facts.push(model.surface === "video" ? "Edit video" : "Edit")
  if (model.settings.generateAudio || model.settings.sound) facts.push("Audio")
  if (model.roles.start && model.roles.end) facts.push("Start & end frame")
  return facts
}

export function ModelPicker({
  models,
  model,
  onModelChange,
}: {
  models: ModelEntry[]
  model: ModelEntry
  onModelChange: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const groups = useMemo(() => {
    const visible = models.filter(
      (m) =>
        !q ||
        m.label.toLowerCase().includes(q) ||
        (BRAND[m.icon ?? ""] ?? "").toLowerCase().includes(q)
    )
    const map = new Map<string, ModelEntry[]>()
    for (const m of visible) {
      const brand = BRAND[m.icon ?? ""] ?? "Other"
      map.set(brand, [...(map.get(brand) ?? []), m])
    }
    return [...map.entries()]
  }, [models, q])
  return (
    <ChipPopover
      tooltip="Model"
      className="w-[22rem] p-0"
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
      trigger={
        <PromptBox.Pill
          aria-label={`Model: ${model.label}`}
          start={<ModelGlyph model={model} />}
          end={<ChevronDown />}
        >
          {model.label}
        </PromptBox.Pill>
      }
    >
      <div className="sticky top-0 z-10 border-b border-white/8 bg-popover p-2">
        <label className="flex h-9 items-center gap-2 rounded-lg bg-white/5 px-2.5 text-sm focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search models"
            aria-label="Search models"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      <div role="listbox" aria-label="Models" className="flex max-h-[26rem] flex-col overflow-y-auto p-1.5">
        {groups.map(([brand, entries]) => (
          <div key={brand} className="flex flex-col pb-1">
            <Heading>{brand}</Heading>
            {entries.map((entry) => {
              const selected = entry.id === model.id
              const facts = modelFacts(entry)
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onModelChange(entry.id)
                    setOpen(false)
                    setQuery("")
                  }}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    selected && "bg-white/6"
                  )}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/6">
                    <ModelGlyph model={entry} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-sm font-medium">
                      {entry.label}
                    </span>
                    {facts.length ? (
                      <span className="flex flex-wrap gap-1">
                        {facts.map((fact) => (
                          <span
                            key={fact}
                            className="rounded bg-white/6 px-1.5 py-px text-[11px] text-muted-foreground"
                          >
                            {fact}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                  {selected ? (
                    <Check className="size-4 shrink-0 text-primary" />
                  ) : null}
                </button>
              )
            })}
          </div>
        ))}
        {groups.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            No model matches “{query}”.
          </p>
        ) : null}
      </div>
    </ChipPopover>
  )
}

/* ── One-line chip row with ‹ › arrows when it overflows ───────────────────── */

export function ScrollRow({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const measure = () => {
    const el = ref.current
    if (!el) return
    const left = el.scrollLeft > 1
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setEdges((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    )
  }
  useLayoutEffect(measure)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    for (const child of Array.from(el.children)) observer.observe(child)
    return () => observer.disconnect()
  })
  const scroll = (dir: 1 | -1) =>
    ref.current?.scrollBy({
      left: dir * ref.current.clientWidth * 0.7,
      behavior: "smooth",
    })
  const arrow =
    "absolute top-1/2 z-10 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-popover/95 text-q-icon-primary shadow-md ring-1 ring-white/10 hover:bg-white/15 [&_svg]:size-4"
  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <div
        ref={ref}
        onScroll={measure}
        className="flex items-center gap-(--hf-space-100) overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {edges.left ? (
        <>
          <span className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-(--hf-color-background-secondary) to-transparent" />
          <button
            type="button"
            aria-label="Scroll settings left"
            className={cn(arrow, "left-0")}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft />
          </button>
        </>
      ) : null}
      {edges.right ? (
        <>
          <span className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-(--hf-color-background-secondary) to-transparent" />
          <button
            type="button"
            aria-label="Scroll settings right"
            className={cn(arrow, "right-0")}
            onClick={() => scroll(1)}
          >
            <ChevronRight />
          </button>
        </>
      ) : null}
    </div>
  )
}
