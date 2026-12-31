import { useCallback, useState } from 'react'

import { type FileInfo } from '@shared/types/index.js'

interface ContextMenuState {
  files: FileInfo[]
  isEmptyArea: boolean
}

export const useFileListState = () => {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [renameDialogOpen, setRenameDialogOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<FileInfo | null>(null)
  const [fileToDelete, setFileToDelete] = useState<FileInfo[] | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [fastDeleteFile, setFastDeleteFile] = useState<FileInfo | null>(null)
  const [propertiesDialogOpen, setPropertiesDialogOpen] = useState(false)
  const [propertiesDialogFile, setPropertiesDialogFile] = useState<FileInfo | null>(null)
  const [permissionsDialogOpen, setPermissionsDialogOpen] = useState(false)
  const [permissionsDialogFile, setPermissionsDialogFile] = useState<FileInfo | null>(null)
  const [imageViewerPath, setImageViewerPath] = useState<string | null>(null)

  const openDeleteDialog = (files: FileInfo[]) => {
    setFileToDelete(files)
    setDeleteDialogOpen(true)
  }

  const closeDeleteDialog = () => {
    setDeleteDialogOpen(false)
    setFileToDelete(null)
  }

  const openRenameDialog = (file: FileInfo) => {
    setRenameTarget(file)
    setRenameDialogOpen(true)
  }

  const closeRenameDialog = () => {
    setRenameDialogOpen(false)
    setRenameTarget(null)
  }

  const openContextMenu = (files: FileInfo[], isEmptyArea: boolean) => {
    setContextMenu({ files, isEmptyArea })
  }

  const closeContextMenu = useCallback(() => {
    setContextMenu(null)
  }, [])

  const openFastDeleteDialog = (file: FileInfo) => {
    setFastDeleteFile(file)
  }

  const closeFastDeleteDialog = () => {
    setFastDeleteFile(null)
  }

  const openPropertiesDialog = (file: FileInfo) => {
    setPropertiesDialogFile(file)
    setPropertiesDialogOpen(true)
  }

  const closePropertiesDialog = () => {
    setPropertiesDialogOpen(false)
    setPropertiesDialogFile(null)
  }

  const openPermissionsDialog = (file: FileInfo) => {
    setPermissionsDialogFile(file)
    setPermissionsDialogOpen(true)
  }

  const closePermissionsDialog = () => {
    setPermissionsDialogOpen(false)
    setPermissionsDialogFile(null)
  }

  const openImageViewer = (file: FileInfo) => {
    setImageViewerPath(file.absolutePath)
  }

  const closeImageViewer = () => {
    setImageViewerPath(null)
  }

  return {
    deleteDialogOpen,
    renameDialogOpen,
    renameTarget,
    fileToDelete,
    contextMenu,
    fastDeleteFile,
    openDeleteDialog,
    closeDeleteDialog,
    openRenameDialog,
    closeRenameDialog,
    openContextMenu,
    closeContextMenu,
    openFastDeleteDialog,
    closeFastDeleteDialog,
    propertiesDialogOpen,
    propertiesDialogFile,
    openPropertiesDialog,
    closePropertiesDialog,
    permissionsDialogOpen,
    permissionsDialogFile,
    openPermissionsDialog,
    closePermissionsDialog,
    imageViewerPath,
    openImageViewer,
    closeImageViewer,
  }
}

export type UseFileListStateReturn = ReturnType<typeof useFileListState>
