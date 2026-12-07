import { useMemo, useState } from "react"
import type { FormEvent, ReactElement } from "react"
import {
  EllipsisVertical,
  Folder,
  FolderInput,
  FolderPlus,
  Home,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  FOLDER_COLORS,
  flattenTree,
  type ProjectDetails,
} from "@/lib/studio/projects"
import { cn } from "@/lib/utils"

export type FolderOption = { id: string; name: string; parentId?: string }

/**
 * New / edit folder: a large name field, an optional description and a colour,
 * like Higgsfield's folder dialog. Uncontrolled with `trigger`, or controlled.
 */
export function FolderDialog({
  trigger,
  open: openProp,
  onOpenChange,
  title = "New folder",
  placeholder = "My folder",
  submitLabel = "Create",
  initial,
  onSubmit,
}: {
  trigger?: ReactElement
  open?: boolean
  onOpenChange?: (open: boolean) => void
  title?: string
  placeholder?: string
  submitLabel?: string
  initial?: { name: string } & ProjectDetails
  onSubmit: (name: string, details: ProjectDetails) => void | Promise<void>
}) {
  const [ownOpen, setOwnOpen] = useState(false)
  const open = openProp ?? ownOpen
  const [name, setName] = useState(initial?.name ?? "")
  const [description, setDescription] = useState(initial?.description ?? "")
  const [showDescription, setShowDescription] = useState(
    Boolean(initial?.description)
  )
  const [color, setColor] = useState<string>(
    initial?.color ?? FOLDER_COLORS[0]
  )
  const [busy, setBusy] = useState(false)

  const changeOpen = (next: boolean) => {
    if (next) {
      setName(initial?.name ?? "")
      setDescription(initial?.description ?? "")
      setShowDescription(Boolean(initial?.description))
      setColor(initial?.color ?? FOLDER_COLORS[0])
    }
    setOwnOpen(next)
    onOpenChange?.(next)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      await onSubmit(name.trim(), {
        color,
        description: description.trim(),
      })
      changeOpen(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent size="xs">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-4">
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={placeholder}
                aria-label="Name"
                maxLength={80}
                className="h-16 w-full bg-transparent text-center text-2xl font-semibold outline-none placeholder:text-white/25"
              />
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    Description
                  </span>
                  <button
                    type="button"
                    aria-label={
                      showDescription ? "Remove description" : "Add description"
                    }
                    className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-white/8 hover:text-foreground"
                    onClick={() => {
                      setShowDescription((s) => !s)
                      if (showDescription) setDescription("")
                    }}
                  >
                    {showDescription ? (
                      <X className="size-4" />
                    ) : (
                      <Plus className="size-4" />
                    )}
                  </button>
                </div>
                {showDescription ? (
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    maxLength={280}
                    placeholder="What goes in here?"
                    aria-label="Description"
                    className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  />
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">Color</span>
                <div
                  role="radiogroup"
                  aria-label="Folder color"
                  className="flex items-center gap-1.5"
                >
                  {FOLDER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={color === c}
                      aria-label={`Color ${c}`}
                      onClick={() => setColor(c)}
                      className={cn(
                        "size-5 rounded-full ring-offset-2 ring-offset-popover transition-shadow focus-visible:outline-none",
                        color === c
                          ? "ring-2 ring-white"
                          : "hover:ring-2 hover:ring-white/40 focus-visible:ring-2 focus-visible:ring-ring"
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </DialogBody>
          <DialogFooter full>
            <Button
              type="submit"
              className="w-full"
              disabled={busy || !name.trim()}
            >
              {busy ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}


/** Pick a destination folder. `excludeIds` (a folder and its children) cannot be chosen. */
export function FolderPickerDialog({
  open,
  onOpenChange,
  title,
  folders,
  currentId,
  excludeIds,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  folders: readonly FolderOption[]
  currentId?: string
  excludeIds?: ReadonlySet<string>
  onPick: (folderId: string | undefined) => void
}) {
  const [query, setQuery] = useState("")
  const rows = useMemo(() => flattenTree(folders), [folders])
  const q = query.trim().toLowerCase()
  const visible = q
    ? rows.filter((row) => row.item.name.toLowerCase().includes(q))
    : rows
  const pick = (id: string | undefined) => {
    onPick(id)
    onOpenChange(false)
  }
  const rowClass =
    "flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-q-body-sm-medium hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xs">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-2">
            {folders.length > 6 ? (
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search folders"
                aria-label="Search folders"
              />
            ) : null}
            <div className="flex max-h-80 flex-col overflow-y-auto">
              {!q ? (
                <button
                  type="button"
                  className={rowClass}
                  disabled={currentId === undefined}
                  onClick={() => pick(undefined)}
                >
                  <Home className="size-4 text-muted-foreground" />
                  No folder (top level)
                </button>
              ) : null}
              {visible.map(({ item, depth }) => (
                <button
                  key={item.id}
                  type="button"
                  className={rowClass}
                  style={q ? undefined : { paddingLeft: 8 + depth * 16 }}
                  disabled={item.id === currentId || excludeIds?.has(item.id)}
                  onClick={() => pick(item.id)}
                >
                  <Folder className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{item.name}</span>
                  {item.id === currentId ? (
                    <span className="ml-auto text-xs text-muted-foreground">
                      Current
                    </span>
                  ) : null}
                </button>
              ))}
              {visible.length === 0 && q ? (
                <p className="px-2 py-3 text-q-caption-sm-regular text-q-text-secondary">
                  No folder matches “{query}”.
                </p>
              ) : null}
            </div>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

/** Hover ⋯ menu on a folder: new subfolder, rename, move, delete. */
export function ProjectActions({
  projectName,
  details,
  noun = "folder",
  onEdit,
  onDelete,
  onCreateChild,
  move,
  className,
}: {
  projectName: string
  details?: ProjectDetails
  /** "project" for a top-level project, "folder" otherwise. */
  noun?: "project" | "folder"
  onEdit: (name: string, details: ProjectDetails) => void | Promise<void>
  onDelete: () => void | Promise<void>
  onCreateChild?: (name: string, details: ProjectDetails) => void | Promise<void>
  move?: {
    folders: readonly FolderOption[]
    currentParentId?: string
    excludeIds: ReadonlySet<string>
    onMove: (parentId: string | undefined) => void
  }
  className?: string
}) {
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [creating, setCreating] = useState(false)
  const [moving, setMoving] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Actions for ${projectName}`}
          className={cn("q-close q-close-sm", className)}
          onClick={(e) => e.stopPropagation()}
        >
          <EllipsisVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          {onCreateChild ? (
            <DropdownMenuItem onClick={() => setCreating(true)}>
              <FolderPlus /> New folder inside
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil /> Edit {noun}
          </DropdownMenuItem>
          {move ? (
            <DropdownMenuItem onClick={() => setMoving(true)}>
              <FolderInput /> Move to…
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDeleting(true)}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {onCreateChild ? (
        <FolderDialog
          open={creating}
          onOpenChange={setCreating}
          title={`New folder in “${projectName}”`}
          onSubmit={onCreateChild}
        />
      ) : null}
      {move ? (
        <FolderPickerDialog
          open={moving}
          onOpenChange={setMoving}
          title={`Move “${projectName}” to…`}
          folders={move.folders}
          currentId={move.currentParentId}
          excludeIds={move.excludeIds}
          onPick={move.onMove}
        />
      ) : null}
      <FolderDialog
        open={renaming}
        onOpenChange={setRenaming}
        title={`Edit ${noun}`}
        submitLabel="Save"
        initial={{ name: projectName, ...details }}
        onSubmit={onEdit}
      />
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent size="xs">
          <DialogHeader>
            <DialogTitle>Delete “{projectName}”?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-q-body-sm-regular text-q-text-secondary">
              {noun === "project"
                ? "Only the project is deleted. Its folders become separate projects, its generations stay in My generations, and nothing is lost."
                : "Only the folder is deleted. Its subfolders and generations move up one level, and nothing is lost."}
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                await onDelete()
                setDeleting(false)
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
