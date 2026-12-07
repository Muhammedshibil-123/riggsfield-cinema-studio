
import { memo, useEffect, useRef, useState } from "react"
import type { CSSProperties, DragEvent } from "react"
import {
  Check,
  Copy,
  Download,
  FolderInput,
  Heart,
  HeartOff,
  ImagePlus,
  Link2,
  RotateCcw,
  Share2,
  Trash2,
} from "lucide-react"

import {
  GenerationTile,
  type CardAction,
} from "@/components/studio/generation-card"
import type { DetailControls } from "@/components/studio/generation-detail"
import { cn } from "@/lib/utils"

import type { TileRect } from "./justified-engine"
import type { GalleryItem, LoadTier } from "./gallery-types"

/** What the host lets a feed do with its items. Absent handlers hide the action. */
export interface FeedHandlers {
  /** Move to Trash (or remove, for failed runs). */
  onDelete?: (item: GalleryItem) => void
  onMove?: (item: GalleryItem) => void
  favoriteIds?: ReadonlySet<string>
  onToggleFavorite?: (item: GalleryItem) => void
  onRecreate?: (item: GalleryItem) => void
  onReference?: (item: GalleryItem) => void
  /** Trash view: bring back / delete for good. */
  onRestore?: (item: GalleryItem) => void
  onDeleteForever?: (item: GalleryItem) => void
  selectedIds?: ReadonlySet<string>
  onToggleSelect?: (item: GalleryItem) => void
}

/**
 * One gallery tile, absolutely positioned at the engine-computed rect.
 * Mounted media stays mounted while scrolling so finished generations never
 * flash back to placeholders.
 */
export interface GalleryTileProps extends FeedHandlers {
  item: GalleryItem
  rect: TileRect
  top: number
  tier: LoadTier
  reducedMotion: boolean
}

function SelectBox({
  item,
  selected,
  selecting,
  onToggle,
}: {
  item: GalleryItem
  selected: boolean
  /** Something in the feed is selected: keep every box visible. */
  selecting: boolean
  onToggle: (item: GalleryItem) => void
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-label={selected ? "Deselect" : "Select"}
      className={cn(
        "absolute top-2 left-2 z-[3] flex size-5 items-center justify-center rounded-md border transition-opacity focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        selected
          ? "border-primary bg-primary text-primary-foreground opacity-100"
          : "border-white/70 bg-black/30 text-transparent backdrop-blur-sm hover:border-white",
        !selected && !selecting && "opacity-100 [@media(hover:hover)]:opacity-0 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100"
      )}
      onClick={(event) => {
        event.stopPropagation()
        onToggle(item)
      }}
    >
      <Check className="size-3.5" strokeWidth={3} />
    </button>
  )
}

/** Drag payload type for dropping a generation on a sidebar folder. */
export const RUN_DRAG_TYPE = "application/x-studio-run"

function dragProps(item: GalleryItem) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.setData(RUN_DRAG_TYPE, item.runId)
      event.dataTransfer.effectAllowed = "move"
    },
  }
}

function rectStyle(rect: TileRect, top: number): CSSProperties {
  return { left: rect.x, top, width: rect.width, height: rect.height }
}

async function copyText(text: string) {
  await navigator.clipboard?.writeText(text)
}

function Placeholder() {
  return <span className="absolute inset-0 bg-card" aria-hidden="true" />
}

function StillMedia({ item, tier }: { item: GalleryItem; tier: LoadTier }) {
  return (
    <>
      <Placeholder />
      <img
        className="absolute inset-0 size-full object-cover"
        src={item.src}
        alt={item.alt}
        loading={tier === "full" ? "eager" : "lazy"}
        decoding="async"
      />
    </>
  )
}

/** Poster by default; plays muted on hover/focus; honours reduced motion. */
function HoverVideo({
  item,
  tier,
  playing,
  reducedMotion,
}: {
  item: GalleryItem
  tier: LoadTier
  playing: boolean
  reducedMotion: boolean
}) {
  const ref = useRef<HTMLVideoElement | null>(null)
  const [loaded, setLoaded] = useState(false)
  const active = playing && !reducedMotion
  const hasPoster = item.src.length > 0
  // Without a poster the first frame is the still, so keep the video visible.
  const showVideo = !hasPoster || (active && loaded)

  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (active) void v.play()?.catch(() => undefined)
    else {
      v.pause()
      try {
        v.currentTime = 0
      } catch {}
    }
  }, [active])

  return (
    <>
      <Placeholder />
      {hasPoster ? (
        <img
          className="absolute inset-0 size-full object-cover"
          src={item.src}
          alt={item.alt}
          loading={tier === "full" ? "eager" : "lazy"}
          decoding="async"
          style={{ opacity: showVideo ? 0 : 1 }}
        />
      ) : null}
      <video
        ref={ref}
        className="absolute inset-0 size-full object-cover"
        muted
        loop
        playsInline
        preload={hasPoster ? "none" : "metadata"}
        poster={hasPoster ? item.src : undefined}
        onLoadedData={() => setLoaded(true)}
        style={{ opacity: showVideo ? 1 : 0 }}
      >
        <source src={item.videoSrc} />
      </video>
    </>
  )
}

function GalleryTileComponent({
  item,
  rect,
  top,
  tier,
  reducedMotion,
  onDelete,
  onMove,
  favoriteIds,
  onToggleFavorite,
  onRecreate,
  onReference,
  onRestore,
  onDeleteForever,
  selectedIds,
  onToggleSelect,
}: GalleryTileProps) {
  const [hovered, setHovered] = useState(false)
  const style = rectStyle(rect, top)
  const favorite = favoriteIds?.has(item.id) ?? false
  const selected = selectedIds?.has(item.id) ?? false
  const selectBox = onToggleSelect ? (
    <SelectBox
      item={item}
      selected={selected}
      selecting={(selectedIds?.size ?? 0) > 0}
      onToggle={onToggleSelect}
    />
  ) : null
  const tileClass = cn(
    "studio-tile group/tile",
    selected && "ring-2 ring-primary ring-inset"
  )
  const inTrash = onRestore != null

  if (item.status === "generating") {
    return (
      <div className="studio-tile" style={style}>
        <GenerationTile state="generating" className="size-full" />
      </div>
    )
  }
  if (item.status === "failed") {
    const remove = inTrash ? onDeleteForever : onDelete
    return (
      <div className={tileClass} style={style}>
        <GenerationTile
          state="failed"
          failureLabel={item.failureLabel}
          className="size-full"
        />
        {selectBox}
        <div className="absolute top-2 right-2 z-[2] flex flex-col gap-1.5 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100">
          {onRecreate && !inTrash ? (
            <button
              type="button"
              aria-label="Try again with this prompt"
              title="Try again"
              className="flex size-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md hover:bg-black/60"
              onClick={() => onRecreate(item)}
            >
              <RotateCcw className="size-4" />
            </button>
          ) : null}
          {inTrash ? (
            <button
              type="button"
              aria-label="Restore"
              className="flex size-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md hover:bg-black/60"
              onClick={() => onRestore(item)}
            >
              <RotateCcw className="size-4" />
            </button>
          ) : null}
          {remove ? (
            <button
              type="button"
              aria-label={inTrash ? "Delete forever" : "Move to trash"}
              className="flex size-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md hover:bg-black/60"
              onClick={() => remove(item)}
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  const isVideo = item.kind === "video"
  const media = isVideo ? (
    <HoverVideo
      item={item}
      tier={tier}
      playing={hovered}
      reducedMotion={reducedMotion}
    />
  ) : (
    <StillMedia item={item} tier={tier} />
  )

  const mediaUrl = () =>
    new URL(item.videoSrc ?? item.src, window.location.href).href
  const isUpload = item.source === "upload"
  const option = (
    show: unknown,
    action: CardAction
  ): CardAction[] => (show ? [action] : [])

  const actions: CardAction[] = inTrash
    ? [
        {
          id: "restore",
          label: "Restore",
          icon: RotateCcw,
          onSelect: () => onRestore(item),
        },
        ...option(onDeleteForever, {
          id: "delete-forever",
          label: "Delete forever",
          icon: Trash2,
          danger: true,
          onSelect: () => onDeleteForever?.(item),
        }),
      ]
    : [
        ...option(onToggleFavorite, {
          id: "favorite",
          label: favorite ? "Remove from favorites" : "Add to favorites",
          icon: favorite ? HeartOff : Heart,
          onSelect: () => onToggleFavorite?.(item),
        }),
        { id: "download", label: "Download", icon: Download },
        ...option(!isUpload, {
          id: "copy",
          label: "Copy prompt",
          icon: Copy,
          onSelect: () => void copyText(item.prompt),
        }),
        ...option(onReference && item.kind === "image", {
          id: "reference",
          label: "Use as reference",
          icon: ImagePlus,
          onSelect: () => onReference?.(item),
        }),
        ...option(onMove, {
          id: "move",
          label: "Move to…",
          icon: FolderInput,
          onSelect: () => onMove?.(item),
        }),
        ...option(onRecreate && !isUpload, {
          id: "recreate",
          label: "Recreate",
          icon: RotateCcw,
          onSelect: () => onRecreate?.(item),
        }),
        {
          id: "share",
          label: "Share",
          icon: Share2,
          onSelect: () => {
            const url = mediaUrl()
            if (navigator.share)
              void navigator
                .share({ text: item.prompt, url })
                .catch(() => undefined)
            else void copyText(`${item.prompt}\n${url}`)
          },
        },
        {
          id: "copy-url",
          label: isVideo ? "Copy video URL" : "Copy image URL",
          icon: Link2,
          onSelect: () => void copyText(mediaUrl()),
        },
        ...option(onDelete, {
          id: "delete",
          label: "Move to trash",
          icon: Trash2,
          danger: true,
          onSelect: () => onDelete?.(item),
        }),
      ]

  const detailControls: DetailControls | undefined = inTrash
    ? undefined
    : {
        ...(onRecreate && !isUpload
          ? { onRecreate: () => onRecreate(item) }
          : {}),
        ...(onReference && item.kind === "image"
          ? { onReference: () => onReference(item) }
          : {}),
        ...(onToggleFavorite
          ? { favorite, onToggleFavorite: () => onToggleFavorite(item) }
          : {}),
        menu: [
          ...option(onMove, {
            id: "move",
            label: "Move to…",
            icon: FolderInput,
            onSelect: () => onMove?.(item),
          }),
          {
            id: "copy-url",
            label: isVideo ? "Copy video URL" : "Copy image URL",
            icon: Link2,
            onSelect: () => void copyText(mediaUrl()),
          },
          ...option(onDelete, {
            id: "delete",
            label: "Move to trash",
            icon: Trash2,
            danger: true,
            onSelect: () => onDelete?.(item),
          }),
        ].map((a) => ({ ...a, onSelect: a.onSelect ?? (() => undefined) })),
      }

  return (
    <div className={tileClass} style={style} {...dragProps(item)}>
      {selectBox}
      {favorite && !selectBox ? (
        <Heart
          aria-label="Favorite"
          className="pointer-events-none absolute top-2 left-2 z-[2] size-4 fill-white text-white drop-shadow"
        />
      ) : null}
      {favorite && selectBox ? (
        <Heart
          aria-label="Favorite"
          className="pointer-events-none absolute bottom-2 left-2 z-[2] size-4 fill-white text-white drop-shadow"
        />
      ) : null}
      <GenerationTile
        className="size-full"
        media={media}
        actions={actions}
        maxActions={5}
        detailControls={detailControls}
        generation={{
          src: isVideo ? (item.videoSrc ?? item.src) : item.src,
          poster: isVideo ? item.src || undefined : undefined,
          mediaType: isVideo ? "video" : "image",
          aspectRatio: item.width / item.height,
          prompt: item.prompt,
          model: item.modelLabel,
          createdAt: item.createdAt,
          settings: item.settings,
        }}
        openLabel={`Open generation: ${item.prompt}`}
        onMouseEnter={isVideo ? () => setHovered(true) : undefined}
        onMouseLeave={isVideo ? () => setHovered(false) : undefined}
        onFocus={isVideo ? () => setHovered(true) : undefined}
        onBlur={isVideo ? () => setHovered(false) : undefined}
      />
    </div>
  )
}

export const GalleryTile = memo(GalleryTileComponent)
