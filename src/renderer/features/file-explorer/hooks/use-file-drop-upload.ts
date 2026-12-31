import type React from 'react'
import { useState } from 'react'
import { dialogApi } from '../../../api/dialog.js'
import { FILE_DRAG_MIME } from './use-file-drag-move.js'

export interface FileDropUpload {
  isDragOver: boolean
  handleDragOver: (e: React.DragEvent) => void
  handleDragLeave: (e: React.DragEvent) => void
  handleDrop: (e: React.DragEvent) => void
}

/** 行内拖动只认私有 MIME：`Files` 才是从操作系统拖进来的上传。 */
function isInternalDrag(e: React.DragEvent): boolean {
  return e.dataTransfer.types.includes(FILE_DRAG_MIME)
}

/** 从操作系统拖入文件/文件夹到列表，交给上传入口。 */
export function useFileDropUpload(
  onDropFiles: (filePaths: string[], folderPaths: string[]) => void,
): FileDropUpload {
  const [isDragOver, setIsDragOver] = useState(false)

  const handleDragOver = (e: React.DragEvent) => {
    if (isInternalDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    if (isInternalDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    if (isInternalDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)

    const filePaths: string[] = []
    const folderPaths: string[] = []

    for (const item of Array.from(e.dataTransfer.items)) {
      const entry = item.webkitGetAsEntry?.()
      const file = item.getAsFile()
      if (!file) continue

      const filePath = dialogApi.getPathForFile(file)
      if (!filePath) continue

      if (entry?.isDirectory) {
        folderPaths.push(filePath)
      } else {
        filePaths.push(filePath)
      }
    }

    if (filePaths.length === 0 && folderPaths.length === 0) return
    onDropFiles(filePaths, folderPaths)
  }

  return { isDragOver, handleDragOver, handleDragLeave, handleDrop }
}
