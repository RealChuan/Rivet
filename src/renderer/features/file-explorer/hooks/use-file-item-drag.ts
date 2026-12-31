import type { DragEvent as ReactDragEvent } from 'react'
import type { FileInfo } from '@shared/types/index.js'
import { FILE_TYPE } from '@shared/constants/index.js'
import {
  dropStateOf,
  FILE_DRAG_MIME,
  type FileDragMove,
  type FileDropState,
} from './use-file-drag-move.js'

export interface FileItemDragController {
  dropState: FileDropState
  isDragging: boolean
  onDragStart: (event: ReactDragEvent<HTMLElement>) => void
  onDragEnd: () => void
  onDragOver: (event: ReactDragEvent<HTMLElement>) => void
  onDragLeave: () => void
  onDrop: (event: ReactDragEvent<HTMLElement>) => void
}

const hasInternalFileDrag = (event: ReactDragEvent<HTMLElement>): boolean =>
  event.dataTransfer.types.includes(FILE_DRAG_MIME)

/**
 * 列表条目共享的拖拽接线：详细信息与图标布局只负责摆放，拖拽语义只在这里维护。
 * 仅目录接受投放且需私有 MIME，避免系统文件拖入误触目录投放。
 */
export function useFileItemDrag(dragMove: FileDragMove, file: FileInfo): FileItemDragController {
  const onDragStart = (event: ReactDragEvent<HTMLElement>) => {
    dragMove.beginDrag(event, file)
  }

  const onDragOver = (event: ReactDragEvent<HTMLElement>) => {
    if (file.type !== FILE_TYPE.DIRECTORY) return
    if (!hasInternalFileDrag(event)) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = dragMove.dragOver(file) ? 'move' : 'none'
  }

  const onDragLeave = () => {
    if (file.type === FILE_TYPE.DIRECTORY) dragMove.dragLeave()
  }

  const onDrop = (event: ReactDragEvent<HTMLElement>) => {
    if (file.type !== FILE_TYPE.DIRECTORY) return
    if (!hasInternalFileDrag(event)) return
    event.preventDefault()
    event.stopPropagation()
    dragMove.dropOn(file)
  }

  return {
    dropState: dropStateOf(dragMove.dropTarget, file.absolutePath),
    isDragging: dragMove.draggingPaths.has(file.absolutePath),
    onDragStart,
    onDragEnd: dragMove.endDrag,
    onDragOver,
    onDragLeave,
    onDrop,
  }
}
