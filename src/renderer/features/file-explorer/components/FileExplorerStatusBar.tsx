import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { PROTOCOL, type ProtocolType } from '@shared/constants/index.js'
import { formatDate, formatFileSize } from '@shared/utils/index.js'
import ParentDirectoryButton from './ParentDirectoryButton.js'
import { SystemInfoPanel } from './SystemInfoPanel.js'

interface FileExplorerStatusBarProps {
  currentPath: string
  onNavigate: () => void
  /** 已选条目数；框选进行中传实时覆盖数 */
  selectedCount: number
  /** 已选文件的总字节数；文件夹不计入 */
  selectedSize: number
  /** 已选文件夹数量；不做递归统计 */
  selectedFolderCount: number
  /** 仅选中一个条目时传入，用于展示已加载的修改时间。 */
  singleSelection?: FileInfo | undefined
  /** 过滤后可见条目数 */
  visibleCount: number
  /** 当前目录已列出的条目数（受列举上限截断） */
  listedCount: number
  isFiltering: boolean
  /** 会话的系统信息入口；只有 SFTP 渲染。 */
  sessionId?: string | undefined
  protocol?: ProtocolType | undefined
}

/** 底部状态条：左侧上级目录与系统信息入口，右侧已选/匹配/总数。详细信息与图标布局共用，高度固定。 */
export const FileExplorerStatusBar = ({
  currentPath,
  onNavigate,
  selectedCount,
  selectedSize,
  selectedFolderCount,
  singleSelection,
  visibleCount,
  listedCount,
  isFiltering,
  sessionId,
  protocol,
}: FileExplorerStatusBarProps) => {
  const { t, i18n } = useTranslation()

  return (
    <div className="flex items-center gap-3 px-4 py-2 border-t border-border shrink-0">
      <div className="flex items-center min-h-7 min-w-0">
        <ParentDirectoryButton currentPath={currentPath} onNavigate={onNavigate} />
      </div>
      {sessionId !== undefined && protocol === PROTOCOL.SFTP && (
        <>
          <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          <SystemInfoPanel sessionId={sessionId} currentPath={currentPath} />
        </>
      )}
      <span className="flex-1" />
      {singleSelection && (
        <span
          data-testid="file-explorer-single-meta"
          className="min-w-0 truncate text-xs text-text-muted tabular-nums"
        >
          {t(($) => $.fileExplorerList.singleModifiedAt, {
            date: formatDate(singleSelection.modifyTime, i18n.language),
          })}
        </span>
      )}
      <span
        data-testid="file-explorer-count"
        className="text-xs text-text-muted tabular-nums whitespace-nowrap"
      >
        {selectedCount > 0 ? (
          <>
            {t(($) => $.fileExplorerList.selectedCount, {
              count: selectedCount,
              total: visibleCount,
            })}
            {selectedSize > 0 && <> · {formatFileSize(selectedSize, i18n.language)}</>}
            {selectedFolderCount > 0 && (
              <>
                {' · '}
                {t(($) => $.fileExplorerList.selectedFolders, { count: selectedFolderCount })}
              </>
            )}
          </>
        ) : isFiltering ? (
          t(($) => $.fileExplorerList.filteredCount, {
            count: visibleCount,
            total: listedCount,
          })
        ) : (
          t(($) => $.fileExplorerList.totalCount, { count: listedCount })
        )}
      </span>
    </div>
  )
}

export default FileExplorerStatusBar
