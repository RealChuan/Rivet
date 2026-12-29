import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  SETTINGS_SECTION,
  SHARE_LINK_TTL_SECONDS,
  TOAST_TYPE,
  type PlayerId,
  type ProtocolType,
} from '@shared/constants/index.js'
import { type FileInfo, isOk } from '@shared/types/index.js'
import { clipboardApi } from '../../../api/clipboard.js'
import { protocolApi } from '../../../api/protocol.js'
import ConfirmationDialog from '../../../components/common/ConfirmationDialog.js'
import TextInputDialog from '../../../components/common/TextInputDialog.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import { ImageViewer } from '../../image-viewer/index.js'
import { useConnectionBookmarks } from '../hooks/use-connection-bookmarks.js'
import { useCopyPath } from '../hooks/use-copy-path.js'
import { type UseFileCopyMoveReturn } from '../hooks/use-file-copy-move.js'
import { useFileDeletion } from '../hooks/use-file-deletion.js'
import { type UseFileListStateReturn } from '../hooks/use-file-list-state.js'
import { useFilePermissions } from '../hooks/use-file-permissions.js'
import { useFileRenaming } from '../hooks/use-file-renaming.js'
import { useFolderCreation } from '../hooks/use-folder-creation.js'
import { usePlayerPlayback } from '../hooks/use-player-playback.js'
import { useTransferDialog } from '../hooks/use-transfer-dialog.js'
import ConflictDialog from './ConflictDialog.js'
import FileExplorerContextMenu from './FileExplorerContextMenu.js'
import FilePropertiesDialog from './FilePropertiesDialog.js'
import PermissionsDialog from './PermissionsDialog.js'
import TargetFolderDialog from './TargetFolderDialog.js'

interface FileExplorerDialogsProps {
  sessionId: string
  currentPath: string
  listState: UseFileListStateReturn
  copyMove: UseFileCopyMoveReturn
  protocol?: ProtocolType | undefined
  isSftp?: boolean | undefined
  isS3?: boolean | undefined
  imageViewerFiles: FileInfo[]
  playableMediaFiles: FileInfo[]
  onClearSelection: () => void
}

export const FileExplorerDialogs = ({
  sessionId,
  currentPath,
  listState,
  copyMove,
  protocol,
  isSftp,
  isS3,
  imageViewerFiles,
  playableMediaFiles,
  onClearSelection,
}: FileExplorerDialogsProps) => {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)
  const openSettings = useUiStore((state) => state.openSettings)

  const { copyPaths } = useCopyPath()
  const {
    configuredPlayers,
    refreshConfiguredPlayers,
    playWithPlayer,
    copyAddress: copyPlayAddress,
  } = usePlayerPlayback(sessionId, protocol)

  useEffect(() => {
    void refreshConfiguredPlayers()
  }, [refreshConfiguredPlayers])

  useEffect(() => {
    if (listState.contextMenu !== null) {
      void refreshConfiguredPlayers()
    }
  }, [listState.contextMenu, refreshConfiguredPlayers])

  const handlePlayMedia = (file: FileInfo, playerId: PlayerId) => {
    void playWithPlayer(
      playerId,
      playableMediaFiles.map((entry) => entry.absolutePath),
      file.absolutePath,
    )
  }

  const handleConfigurePlayers = () => {
    openSettings(SETTINGS_SECTION.PLAYBACK)
  }

  const handleCopyPlayAddress = (file: FileInfo) => {
    void copyPlayAddress(file.absolutePath)
  }

  const handleShareLink = (file: FileInfo) => {
    void (async () => {
      try {
        const url = await protocolApi.shareLink(sessionId, file, SHARE_LINK_TTL_SECONDS)
        await clipboardApi.writeText(url)
        addToast({ type: TOAST_TYPE.SUCCESS, message: t(($) => $.toast.shareLinkSuccess) })
      } catch (error) {
        addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
      }
    })()
  }
  const { bookmarkedPaths, toggleBookmark } = useConnectionBookmarks(sessionId)
  const { handleDelete, handleFastDelete } = useFileDeletion(sessionId)
  const [fastDeleteFile, setFastDeleteFile] = useState<FileInfo | null>(null)
  const { handleRename } = useFileRenaming(sessionId)
  const { handleChangePermissions } = useFilePermissions(sessionId)
  const { handleCreateFolder } = useFolderCreation(sessionId)
  const { openFilePicker, openFolderPicker, openDownloadDialog } = useTransferDialog({
    sessionId,
    currentPath,
  })

  const {
    deleteDialogOpen,
    closeDeleteDialog,
    fileToDelete,
    renameDialogOpen,
    renameTarget,
    closeRenameDialog,
    newFolderDialogOpen,
    setNewFolderDialogOpen,
    contextMenu,
    openDeleteDialog,
    openRenameDialog,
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
  } = listState

  const {
    handleCopy,
    handleCut,
    handlePaste,
    canPaste,
    handleCopyTo,
    handleFastCopyTo,
    handleMoveTo,
    handleSelectTargetFolder,
    handleConflictResolution,
    targetFolderDialogOpen,
    conflictDialogOpen,
    conflicts,
    pendingFiles,
    pendingTargetDir,
    setTargetFolderDialogOpen,
    setConflictDialogOpen,
  } = copyMove

  const handlePasteHere = () => {
    void handlePaste(currentPath)
  }

  const handleRenameWrapper = (newName: string) => {
    if (renameTarget) {
      void handleRename(renameTarget, newName)
      closeRenameDialog()
    }
  }

  const handleCreateFolderWrapper = (folderName: string) => {
    void handleCreateFolder(currentPath, folderName)
  }

  return (
    <>
      <ConfirmationDialog
        open={deleteDialogOpen}
        onClose={closeDeleteDialog}
        title={
          fileToDelete?.length === 1
            ? t(($) => $.confirmationDialog.confirmDeleteTitle)
            : t(($) => $.confirmationDialog.confirmDeleteMultipleTitle)
        }
        message={
          fileToDelete?.length === 1
            ? t(($) => $.confirmationDialog.confirmDeleteMessage, { name: fileToDelete[0]?.name })
            : t(($) => $.confirmationDialog.confirmDeleteMultipleMessage, {
                count: fileToDelete?.length ?? 0,
              })
        }
        confirmText={t(($) => $.common.action.delete)}
        type="danger"
        onConfirm={() => {
          if (fileToDelete) {
            void handleDelete(fileToDelete).then((deleted) => {
              if (deleted) onClearSelection()
            })
          }
          closeDeleteDialog()
        }}
      />

      <ConfirmationDialog
        open={fastDeleteFile !== null}
        onClose={() => setFastDeleteFile(null)}
        title={t(($) => $.confirmationDialog.confirmFastDeleteTitle)}
        message={t(($) => $.confirmationDialog.confirmFastDeleteMessage, {
          name: fastDeleteFile?.name ?? '',
        })}
        confirmText={t(($) => $.file.action.fastDelete)}
        type="danger"
        onConfirm={() => {
          if (fastDeleteFile) {
            void handleFastDelete(fastDeleteFile).then((deleted) => {
              if (deleted) onClearSelection()
            })
          }
          setFastDeleteFile(null)
        }}
      />

      <TextInputDialog
        open={renameDialogOpen}
        onClose={closeRenameDialog}
        title={t(($) => $.file.action.rename)}
        placeholder={t(($) => $.textInputDialog.newNamePlaceholder)}
        defaultValue={renameTarget?.name ?? ''}
        submitText={t(($) => $.file.action.rename)}
        onSubmit={handleRenameWrapper}
      />

      <TextInputDialog
        open={newFolderDialogOpen}
        onClose={() => setNewFolderDialogOpen(false)}
        title={t(($) => $.file.action.newFolder)}
        placeholder={t(($) => $.textInputDialog.folderNamePlaceholder)}
        submitText={t(($) => $.common.action.create)}
        onSubmit={handleCreateFolderWrapper}
      />

      {targetFolderDialogOpen && (
        <TargetFolderDialog
          open
          onClose={() => setTargetFolderDialogOpen(false)}
          onConfirm={(targetDir) => {
            void handleSelectTargetFolder(targetDir).then((result) => {
              if (isOk(result)) {
                setTargetFolderDialogOpen(false)
              } else {
                addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, result.error) })
              }
            })
          }}
          sessionId={sessionId}
        />
      )}

      <ConflictDialog
        open={conflictDialogOpen}
        onClose={() => setConflictDialogOpen(false)}
        conflicts={conflicts}
        onConfirm={handleConflictResolution}
        targetDir={pendingTargetDir ?? null}
        files={pendingFiles}
      />

      <FilePropertiesDialog
        open={propertiesDialogOpen}
        onClose={closePropertiesDialog}
        file={propertiesDialogFile}
        isSftp={isSftp}
        onEditPermissions={(file) => {
          closePropertiesDialog()
          openPermissionsDialog(file)
        }}
      />

      <PermissionsDialog
        open={permissionsDialogOpen}
        onClose={closePermissionsDialog}
        file={permissionsDialogFile}
        onApply={(mode) => {
          if (!permissionsDialogFile) return
          void handleChangePermissions(permissionsDialogFile, mode)
          closePermissionsDialog()
        }}
      />

      {imageViewerPath && (
        <ImageViewer
          sessionId={sessionId}
          files={imageViewerFiles}
          initialPath={imageViewerPath}
          onClose={closeImageViewer}
          onDeleteImage={(file) => handleDelete([file])}
        />
      )}

      <FileExplorerContextMenu
        files={contextMenu?.files ?? []}
        isEmptyArea={contextMenu?.isEmptyArea ?? false}
        canPaste={canPaste}
        onCopy={handleCopy}
        onCut={handleCut}
        onPaste={handlePasteHere}
        onCopyTo={handleCopyTo}
        onMoveTo={handleMoveTo}
        onDelete={openDeleteDialog}
        onFastCopyTo={handleFastCopyTo}
        onFastDelete={setFastDeleteFile}
        onRename={openRenameDialog}
        onCreateFolder={() => setNewFolderDialogOpen(true)}
        onUploadFiles={() => void openFilePicker()}
        onUploadFolder={() => void openFolderPicker()}
        onDownload={(files) => {
          void openDownloadDialog(
            files.map((f) => ({
              path: f.absolutePath,
              name: f.name,
              type: f.type,
              size: f.size,
            })),
          )
        }}
        onViewImage={openImageViewer}
        configuredPlayers={configuredPlayers}
        onPlayWithPlayer={handlePlayMedia}
        onConfigurePlayers={handleConfigurePlayers}
        onCopyPlayAddress={handleCopyPlayAddress}
        onProperties={openPropertiesDialog}
        onPermissions={openPermissionsDialog}
        isSftp={isSftp}
        isS3={isS3}
        onShareLink={handleShareLink}
        onCopyPath={(files) => {
          const paths = files.length > 0 ? files.map((file) => file.absolutePath) : [currentPath]
          void copyPaths(paths)
        }}
        isBookmarked={(file) => bookmarkedPaths.has(file.absolutePath)}
        onToggleBookmark={(file) => toggleBookmark(file.absolutePath)}
      />
    </>
  )
}

export default FileExplorerDialogs
