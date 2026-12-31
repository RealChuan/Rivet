import {
  Plus,
  Upload,
  FolderUp,
  Download,
  Copy,
  CopyPlus,
  ClipboardCopy,
  ClipboardPaste,
  FolderInput,
  Pencil,
  Scissors,
  Star,
  Trash,
  Info,
  Lock,
  Link2,
  ChevronRight,
  Eye,
  Play,
  Ellipsis,
} from 'lucide-react'
import { ContextMenu as ContextMenuPrimitive } from 'radix-ui'
import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { FILE_TYPE, PLAYER_DEFINITIONS, type PlayerId } from '@shared/constants/index.js'
import { type FileInfo } from '@shared/types/index.js'
import { isPlayableMediaFile, isViewableImageFile } from '@shared/utils/index.js'
import { formatCommandShortcut } from '../../../commands/shortcuts.js'
import { cn } from '../../../utils/index.js'

interface FileExplorerContextMenuProps {
  files: FileInfo[]
  isEmptyArea: boolean
  canPaste: boolean
  onCopy: (files: FileInfo[]) => void
  onCut: (files: FileInfo[]) => void
  onPaste: () => void
  onCopyTo: (files: FileInfo[]) => void
  onMoveTo: (files: FileInfo[]) => void
  onDelete: (files: FileInfo[]) => void
  /** 仅 SFTP：服务端 `cp -a` 快路径，打开目标目录对话框 */
  onFastCopyTo: (files: FileInfo[]) => void
  /** 仅 SFTP 单目录：服务端 `rm -rf` 快路径 */
  onFastDelete: (file: FileInfo) => void
  onRename: (file: FileInfo) => void
  onCreateFolder: () => void
  onUploadFiles: () => void
  onUploadFolder: () => void
  onDownload: (files: FileInfo[]) => void
  onViewImage: (file: FileInfo) => void
  configuredPlayers: readonly PlayerId[]
  onPlayWithPlayer: (file: FileInfo, playerId: PlayerId) => void
  onConfigurePlayers: () => void
  onCopyPlayAddress: (file: FileInfo) => void
  onProperties: (file: FileInfo) => void
  /** 仅 SFTP 会话的单个条目可用 */
  onPermissions: (file: FileInfo) => void
  isSftp?: boolean | undefined
  onShareLink: (file: FileInfo) => void
  isS3?: boolean | undefined
  /** 传入空数组表示复制当前目录路径 */
  onCopyPath: (files: FileInfo[]) => void
  isBookmarked: (file: FileInfo) => boolean
  onToggleBookmark: (file: FileInfo) => void
}

export const FileExplorerContextMenu = ({
  files,
  isEmptyArea,
  canPaste,
  onCopy,
  onCut,
  onPaste,
  onCopyTo,
  onMoveTo,
  onDelete,
  onFastCopyTo,
  onFastDelete,
  onRename,
  onCreateFolder,
  onUploadFiles,
  onUploadFolder,
  onDownload,
  onViewImage,
  configuredPlayers,
  onPlayWithPlayer,
  onConfigurePlayers,
  onCopyPlayAddress,
  onProperties,
  onPermissions,
  isSftp,
  onShareLink,
  isS3,
  onCopyPath,
  isBookmarked,
  onToggleBookmark,
}: FileExplorerContextMenuProps) => {
  const { t } = useTranslation()

  const singleItem = files.length === 1 ? files[0] : undefined
  const singleDirectory = singleItem?.type === FILE_TYPE.DIRECTORY ? singleItem : undefined
  const singleViewableImage = singleItem && isViewableImageFile(singleItem) ? singleItem : undefined
  const singlePlayableMedia = singleItem && isPlayableMediaFile(singleItem) ? singleItem : undefined
  const bookmarked = singleDirectory ? isBookmarked(singleDirectory) : false

  const itemClass = cn(
    'w-full px-3 py-2 text-left text-xs text-text',
    'bg-transparent border-none rounded',
    'flex items-center gap-2 transition-colors',
    'data-highlighted:bg-hover data-highlighted:outline-none',
    'focus-visible:outline-none',
  )
  const primaryItemClass = cn(
    'flex-1 min-w-14 px-2 py-1.5 text-xs text-text',
    'bg-transparent border-none rounded-md',
    'flex flex-col items-center justify-center gap-1 transition-colors',
    'data-highlighted:bg-hover data-highlighted:outline-none',
    'focus-visible:outline-none',
  )

  const menuContentClass = cn(
    'bg-glass-bg rounded-md shadow-dropdown',
    'border border-glass-border p-1 min-w-40 z-1000 animate-menu-in',
  )

  const hasMoreItems =
    isSftp === true ||
    singlePlayableMedia !== undefined ||
    singleDirectory !== undefined ||
    (singleItem !== undefined && isS3 === true && singleItem.type === FILE_TYPE.FILE)

  const renderMoreMenu = (children: ReactNode) => (
    <ContextMenuPrimitive.Sub>
      <ContextMenuPrimitive.SubTrigger
        data-testid="context-more"
        className={cn(itemClass, 'justify-between')}
      >
        <span className="flex items-center gap-2">
          <Ellipsis className="size-3.5 stroke-current stroke-2" />
          {t(($) => $.file.action.more)}
        </span>
        <ChevronRight className="size-3.5 stroke-current stroke-2" />
      </ContextMenuPrimitive.SubTrigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.SubContent className={menuContentClass}>
          {children}
        </ContextMenuPrimitive.SubContent>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Sub>
  )

  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content className={menuContentClass}>
        {isEmptyArea ? (
          <>
            <ContextMenuPrimitive.Item
              className={cn(itemClass, 'data-disabled:opacity-40 data-disabled:cursor-default')}
              disabled={!canPaste}
              onSelect={() => onPaste()}
            >
              <ClipboardPaste className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.paste)}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Separator className="h-px bg-border my-1" />
            <ContextMenuPrimitive.Item className={itemClass} onSelect={() => onCreateFolder()}>
              <Plus className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.newFolder)}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Separator className="h-px bg-border my-1" />
            <ContextMenuPrimitive.Item className={itemClass} onSelect={() => onUploadFiles()}>
              <Upload className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.uploadFiles)}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Item className={itemClass} onSelect={() => onUploadFolder()}>
              <FolderUp className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.uploadFolder)}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Separator className="h-px bg-border my-1" />
            <ContextMenuPrimitive.Item
              data-testid="context-copy-path"
              className={itemClass}
              onSelect={() => onCopyPath([])}
            >
              <ClipboardCopy className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.copyPath)}
            </ContextMenuPrimitive.Item>
          </>
        ) : (
          <>
            <div data-testid="context-primary-actions" className="flex items-stretch gap-0.5 pb-2">
              <ContextMenuPrimitive.Item
                className={primaryItemClass}
                title={`${t(($) => $.file.action.cut)} (${formatCommandShortcut('selection.cut')})`}
                onSelect={() => onCut(files)}
              >
                <Scissors className="size-4 stroke-current stroke-2" />
                <span>
                  {t(($) => $.file.action.cut)}
                  {files.length > 1 ? ` (${files.length})` : ''}
                </span>
              </ContextMenuPrimitive.Item>
              <ContextMenuPrimitive.Item
                className={primaryItemClass}
                title={`${t(($) => $.file.action.copy)} (${formatCommandShortcut('selection.copy')})`}
                onSelect={() => onCopy(files)}
              >
                <Copy className="size-4 stroke-current stroke-2" />
                <span>
                  {t(($) => $.file.action.copy)}
                  {files.length > 1 ? ` (${files.length})` : ''}
                </span>
              </ContextMenuPrimitive.Item>
              {files.length === 1 && (
                <ContextMenuPrimitive.Item
                  data-testid="context-rename"
                  className={primaryItemClass}
                  title={`${t(($) => $.file.action.rename)} (${formatCommandShortcut('file.rename')})`}
                  onSelect={() => {
                    const file = files[0]
                    if (file) onRename(file)
                  }}
                >
                  <Pencil className="size-4 stroke-current stroke-2" />
                  <span>{t(($) => $.file.action.rename)}</span>
                </ContextMenuPrimitive.Item>
              )}
              <ContextMenuPrimitive.Item
                data-testid="context-delete"
                className={cn(primaryItemClass, 'text-danger data-highlighted:bg-danger-light')}
                title={`${t(($) => $.common.action.delete)} (${formatCommandShortcut('file.delete')})`}
                onSelect={() => onDelete(files)}
              >
                <Trash className="size-4 stroke-current stroke-2" />
                <span>
                  {t(($) => $.common.action.delete)}
                  {files.length > 1 ? ` (${files.length})` : ''}
                </span>
              </ContextMenuPrimitive.Item>
            </div>
            <ContextMenuPrimitive.Separator className="h-px bg-border my-1" />
            {singleViewableImage && (
              <ContextMenuPrimitive.Item
                data-testid="context-view-image"
                className={itemClass}
                onSelect={() => onViewImage(singleViewableImage)}
              >
                <Eye className="size-3.5 stroke-current stroke-2" />
                {t(($) => $.imageViewer.open)}
              </ContextMenuPrimitive.Item>
            )}
            {singlePlayableMedia && (
              <ContextMenuPrimitive.Sub>
                <ContextMenuPrimitive.SubTrigger
                  data-testid="context-play"
                  className={cn(itemClass, 'justify-between')}
                >
                  <span className="flex items-center gap-2">
                    <Play className="size-3.5 stroke-current stroke-2" />
                    {t(($) => $.file.action.playWith)}
                  </span>
                  <ChevronRight className="size-3.5 stroke-current stroke-2" />
                </ContextMenuPrimitive.SubTrigger>
                <ContextMenuPrimitive.Portal>
                  <ContextMenuPrimitive.SubContent className={menuContentClass}>
                    {configuredPlayers.length > 0 ? (
                      configuredPlayers.map((playerId) => {
                        const definition = PLAYER_DEFINITIONS.find((entry) => entry.id === playerId)
                        if (definition === undefined) return null
                        return (
                          <ContextMenuPrimitive.Item
                            key={playerId}
                            data-testid={`context-play-${playerId}`}
                            className={itemClass}
                            onSelect={() => onPlayWithPlayer(singlePlayableMedia, playerId)}
                          >
                            {definition.displayName}
                          </ContextMenuPrimitive.Item>
                        )
                      })
                    ) : (
                      <ContextMenuPrimitive.Item
                        data-testid="context-configure-player"
                        className={itemClass}
                        onSelect={() => onConfigurePlayers()}
                      >
                        {t(($) => $.file.action.configurePlayer)}
                      </ContextMenuPrimitive.Item>
                    )}
                  </ContextMenuPrimitive.SubContent>
                </ContextMenuPrimitive.Portal>
              </ContextMenuPrimitive.Sub>
            )}
            <ContextMenuPrimitive.Item className={itemClass} onSelect={() => onDownload(files)}>
              <Download className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.download)} {files.length > 1 ? `(${files.length})` : ''}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Item
              data-testid="context-copy-to"
              className={itemClass}
              onSelect={() => onCopyTo(files)}
            >
              <CopyPlus className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.copyTo)} {files.length > 1 ? `(${files.length})` : ''}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Item
              data-testid="context-move-to"
              className={itemClass}
              onSelect={() => onMoveTo(files)}
            >
              <FolderInput className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.moveTo)} {files.length > 1 ? `(${files.length})` : ''}
            </ContextMenuPrimitive.Item>
            <ContextMenuPrimitive.Separator className="h-px bg-border my-1" />
            <ContextMenuPrimitive.Item
              data-testid="context-copy-path"
              className={itemClass}
              onSelect={() => onCopyPath(files)}
            >
              <ClipboardCopy className="size-3.5 stroke-current stroke-2" />
              {t(($) => $.file.action.copyPath)} {files.length > 1 ? `(${files.length})` : ''}
            </ContextMenuPrimitive.Item>
            {singleItem && (
              <ContextMenuPrimitive.Item
                data-testid="context-properties"
                className={itemClass}
                onSelect={() => onProperties(singleItem)}
              >
                <Info className="size-3.5 stroke-current stroke-2" />
                {t(($) => $.file.action.properties)}
              </ContextMenuPrimitive.Item>
            )}
            {hasMoreItems && (
              <>
                <ContextMenuPrimitive.Separator className="h-px bg-border my-1" />
                {renderMoreMenu(
                  <>
                    {singlePlayableMedia && (
                      <ContextMenuPrimitive.Item
                        data-testid="context-copy-play-url"
                        className={itemClass}
                        onSelect={() => onCopyPlayAddress(singlePlayableMedia)}
                      >
                        <ClipboardCopy className="size-3.5 stroke-current stroke-2" />
                        {t(($) => $.file.action.copyPlayAddress)}
                      </ContextMenuPrimitive.Item>
                    )}
                    {singleDirectory && (
                      <ContextMenuPrimitive.Item
                        data-testid="context-bookmark"
                        className={itemClass}
                        onSelect={() => onToggleBookmark(singleDirectory)}
                      >
                        <Star
                          className={cn(
                            'size-3.5 stroke-current stroke-2',
                            bookmarked && 'fill-current text-accent',
                          )}
                        />
                        {bookmarked ? t(($) => $.bookmarks.remove) : t(($) => $.bookmarks.add)}
                      </ContextMenuPrimitive.Item>
                    )}
                    {singleItem && isS3 && singleItem.type === FILE_TYPE.FILE && (
                      <ContextMenuPrimitive.Item
                        data-testid="context-share-link"
                        className={itemClass}
                        onSelect={() => onShareLink(singleItem)}
                      >
                        <Link2 className="size-3.5 stroke-current stroke-2" />
                        {t(($) => $.file.action.shareLink)}
                      </ContextMenuPrimitive.Item>
                    )}
                    {singleItem && isSftp && (
                      <ContextMenuPrimitive.Item
                        data-testid="context-permissions"
                        className={itemClass}
                        onSelect={() => onPermissions(singleItem)}
                      >
                        <Lock className="size-3.5 stroke-current stroke-2" />
                        {t(($) => $.file.action.permissions)}
                      </ContextMenuPrimitive.Item>
                    )}
                    {isSftp && (
                      <>
                        <ContextMenuPrimitive.Separator className="h-px bg-border my-1" />
                        <ContextMenuPrimitive.Item
                          data-testid="context-fast-copy"
                          className={itemClass}
                          onSelect={() => onFastCopyTo(files)}
                        >
                          <CopyPlus className="size-3.5 stroke-current stroke-2" />
                          {t(($) => $.file.action.fastCopy)}{' '}
                          {files.length > 1 ? `(${files.length})` : ''}
                        </ContextMenuPrimitive.Item>
                        {singleDirectory && (
                          <ContextMenuPrimitive.Item
                            data-testid="context-fast-delete"
                            className={cn(
                              itemClass,
                              'text-danger data-highlighted:bg-danger-light',
                            )}
                            onSelect={() => onFastDelete(singleDirectory)}
                          >
                            <Trash className="size-3.5 stroke-current stroke-2" />
                            {t(($) => $.file.action.fastDelete)}
                          </ContextMenuPrimitive.Item>
                        )}
                      </>
                    )}
                  </>,
                )}
              </>
            )}
          </>
        )}
      </ContextMenuPrimitive.Content>
    </ContextMenuPrimitive.Portal>
  )
}

export default FileExplorerContextMenu
