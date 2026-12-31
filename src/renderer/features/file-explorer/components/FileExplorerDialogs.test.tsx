import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import type { UseFileCopyMoveReturn } from '../hooks/use-file-copy-move.js'
import type { UseFileListStateReturn } from '../hooks/use-file-list-state.js'
import { FileExplorerDialogs } from './FileExplorerDialogs.js'

const contextMenuProps = vi.hoisted(() => ({
  current: null as { onCreateFolder?: () => void } | null,
}))

vi.mock('../../../utils/index.js', () => ({
  cn: (...args: unknown[]) => args.filter(Boolean).join(' '),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), catch: vi.fn() },
}))

vi.mock('../../../api/protocol.js', () => ({
  protocolApi: { shareLink: vi.fn() },
}))

vi.mock('../../../api/clipboard.js', () => ({
  clipboardApi: { writeText: vi.fn() },
}))

vi.mock('../../../stores/index.js', () => ({
  useUiStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ addToast: vi.fn(), openSettings: vi.fn() }),
}))

vi.mock('../hooks/use-connection-bookmarks.js', () => ({
  useConnectionBookmarks: () => ({
    paths: [],
    bookmarkedPaths: new Set<string>(),
    toggleBookmark: vi.fn(),
  }),
}))

vi.mock('../hooks/use-copy-path.js', () => ({
  useCopyPath: () => ({ copyPaths: vi.fn() }),
}))

vi.mock('../hooks/use-file-deletion.js', () => ({
  useFileDeletion: () => ({ handleDelete: vi.fn(), handleFastDelete: vi.fn() }),
}))

vi.mock('../hooks/use-file-renaming.js', () => ({
  useFileRenaming: () => ({ handleRename: vi.fn() }),
}))

vi.mock('../hooks/use-file-permissions.js', () => ({
  useFilePermissions: () => ({ handleChangePermissions: vi.fn() }),
}))

vi.mock('../hooks/use-player-playback.js', () => ({
  usePlayerPlayback: () => ({
    configuredPlayers: [],
    refreshConfiguredPlayers: vi.fn(),
    play: vi.fn(),
    playWithPlayer: vi.fn(),
    copyAddress: vi.fn(),
  }),
}))

vi.mock('../hooks/use-transfer-dialog.js', () => ({
  useTransferDialog: () => ({
    openFilePicker: vi.fn(),
    openFolderPicker: vi.fn(),
    openDownloadDialog: vi.fn(),
  }),
}))

vi.mock('../../image-viewer/index.js', () => ({
  ImageViewer: () => null,
}))

vi.mock('./FileExplorerContextMenu.js', () => ({
  default: (props: { onCreateFolder?: () => void }) => {
    contextMenuProps.current = props
    return null
  },
}))

vi.mock('./FilePropertiesDialog.js', () => ({ default: () => null }))
vi.mock('./PermissionsDialog.js', () => ({ default: () => null }))
vi.mock('./TargetFolderDialog.js', () => ({ default: () => null }))

const sourceFile: FileInfo = {
  name: 'source.txt',
  type: 'file',
  size: 100,
  modifyTime: 1000,
  permissions: 'rw-r--r--',
  owner: 'user1',
  absolutePath: '/source/source.txt',
  isHidden: false,
}

const targetFile: FileInfo = {
  name: 'source.txt',
  type: 'file',
  size: 200,
  modifyTime: 2000,
  permissions: 'rw-r--r--',
  owner: 'user2',
  absolutePath: '/target/source.txt',
  isHidden: false,
}

const noop = () => undefined

const listState: UseFileListStateReturn = {
  deleteDialogOpen: false,
  renameDialogOpen: false,
  renameTarget: null,
  fileToDelete: null,
  contextMenu: null,
  fastDeleteFile: null,
  openDeleteDialog: noop,
  closeDeleteDialog: noop,
  openRenameDialog: noop,
  closeRenameDialog: noop,
  openContextMenu: noop,
  closeContextMenu: noop,
  openFastDeleteDialog: noop,
  closeFastDeleteDialog: noop,
  propertiesDialogOpen: false,
  propertiesDialogFile: null,
  openPropertiesDialog: noop,
  closePropertiesDialog: noop,
  permissionsDialogOpen: false,
  permissionsDialogFile: null,
  openPermissionsDialog: noop,
  closePermissionsDialog: noop,
  imageViewerPath: null,
  openImageViewer: noop,
  closeImageViewer: noop,
}

const copyMoveOf = (pendingOperation: 'copy' | 'move'): UseFileCopyMoveReturn => ({
  handleCopyTo: noop,
  handleFastCopyTo: noop,
  handleMoveTo: noop,
  handleCopy: noop,
  handleCut: noop,
  handlePaste: () => Promise.resolve({ success: true, value: undefined, error: null }),
  canPaste: false,
  cutPaths: new Set<string>(),
  handleSelectTargetFolder: () => Promise.resolve({ success: true, value: undefined, error: null }),
  handleConflictResolution: () => Promise.resolve(),
  targetFolderDialogOpen: false,
  conflictDialogOpen: true,
  conflicts: [{ sourceFile, targetFile, targetExists: true }],
  pendingOperation,
  pendingFiles: [sourceFile],
  pendingTargetDir: targetFile,
  closeTargetFolderDialog: noop,
  closeConflictDialog: noop,
})

const renderDialogs = (
  overrides: { copyMove?: UseFileCopyMoveReturn; onRequestNewFolder?: () => void } = {},
) =>
  render(
    <FileExplorerDialogs
      sessionId="s1"
      currentPath="/"
      listState={listState}
      copyMove={overrides.copyMove ?? copyMoveOf('copy')}
      imageViewerFiles={[]}
      playableMediaFiles={[]}
      onRequestNewFolder={overrides.onRequestNewFolder}
      onClearSelection={noop}
    />,
  )

describe('FileExplorerDialogs', () => {
  it('移动冲突时不显示覆盖选项', () => {
    renderDialogs({ copyMove: copyMoveOf('move') })

    expect(screen.queryByText('conflict.overwrite')).toBeNull()
  })

  it('复制冲突时保留覆盖选项', () => {
    renderDialogs({ copyMove: copyMoveOf('copy') })

    expect(screen.getByText('conflict.overwrite')).not.toBeNull()
  })

  it('右键新建文件夹走外部单一入口', () => {
    const onRequestNewFolder = vi.fn()
    renderDialogs({ onRequestNewFolder })

    const onCreateFolder = contextMenuProps.current?.onCreateFolder
    expect(typeof onCreateFolder).toBe('function')
    act(() => {
      onCreateFolder?.()
    })

    expect(onRequestNewFolder).toHaveBeenCalledTimes(1)
  })
})
