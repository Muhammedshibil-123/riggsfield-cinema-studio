import { useState } from "react"
import type { DragEvent } from "react"

import { RUN_DRAG_TYPE } from "./gallery/gallery-tile"

export const FOLDER_DRAG_TYPE = "application/x-studio-folder"
const ROOT = "__root__"

function accepts(event: DragEvent) {
  const types = Array.from(event.dataTransfer.types)
  return types.includes(FOLDER_DRAG_TYPE) || types.includes(RUN_DRAG_TYPE)
}

export function folderDragProps(folderId: string) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.stopPropagation()
      event.dataTransfer.setData(FOLDER_DRAG_TYPE, folderId)
      event.dataTransfer.effectAllowed = "move"
    },
  }
}

/** Drop targets for folders: accepts dragged folders and generations.
    `targetId` undefined means the top level. */
export function useFolderDrop({
  onMoveProject,
  onMoveRun,
  onDropped,
}: {
  onMoveProject: (projectId: string, parentId: string | undefined) => void
  onMoveRun: (runId: string, projectId: string | undefined) => void
  onDropped?: (targetId: string | undefined) => void
}) {
  const [over, setOver] = useState<string | null>(null)
  const isOver = (targetId: string | undefined) => over === (targetId ?? ROOT)
  const dropProps = (targetId: string | undefined) => {
    const key = targetId ?? ROOT
    return {
      "data-drop": over === key ? "true" : undefined,
      onDragOver: (event: DragEvent) => {
        if (!accepts(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = "move"
        if (over !== key) setOver(key)
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver((current) => (current === key ? null : current))
      },
      onDrop: (event: DragEvent) => {
        if (!accepts(event)) return
        event.preventDefault()
        event.stopPropagation()
        setOver(null)
        const folderId = event.dataTransfer.getData(FOLDER_DRAG_TYPE)
        const runId = event.dataTransfer.getData(RUN_DRAG_TYPE)
        if (folderId) {
          if (folderId !== targetId) onMoveProject(folderId, targetId)
        } else if (runId) onMoveRun(runId, targetId)
        onDropped?.(targetId)
      },
    }
  }
  return { dropProps, isOver }
}
