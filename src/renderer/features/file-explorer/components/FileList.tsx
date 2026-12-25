import type { VirtualItem } from '@tanstack/react-virtual'
import type React from 'react'
import type { RefObject } from 'react'
import type { FileInfo } from '@shared/types/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import type { SelectionModel } from '../hooks/use-selection.js'
import { computeTotalWidth, type ColumnWidths } from '../hooks/use-column-resizing.js'
import { dropStateOf, type FileDragMove } from '../hooks/use-file-drag-move.js'
import FileListItem from './FileListItem.js'

interface FileListProps {
  sessionId: string
  thumbnailService: ThumbnailService
  entries: FileInfo[]
  virtualRows: VirtualItem[]
  totalSize: number
  rowHeight: number
  columnWidths: ColumnWidths
  isSftp: boolean
  selection: SelectionModel
  /** 框选过程中实时覆盖的条目，松手后才写回 selection */
  dragSelection: ReadonlySet<string>
  /** 剪切中的条目，置灰显示 */
  cutSelection: ReadonlySet<string>
  /** 已加书签的条目，名称后显示书签标记 */
  bookmarkedPaths: ReadonlySet<string>
  /** 远程内拖拽移动 */
  dragMove: FileDragMove
  scrollRef: RefObject<HTMLDivElement | null>
  onActivate: (file: FileInfo) => void
  onContextMenu: (file: FileInfo) => void
  onHover: (name: string | null) => void
  onMouseDown: (e: React.MouseEvent) => void
}

export const FileList = ({
  sessionId,
  thumbnailService,
  entries,
  virtualRows,
  totalSize,
  rowHeight,
  columnWidths,
  isSftp,
  selection,
  dragSelection,
  cutSelection,
  bookmarkedPaths,
  dragMove,
  scrollRef,
  onActivate,
  onContextMenu,
  onHover,
  onMouseDown,
}: FileListProps) => {
  const totalWidth = computeTotalWidth(columnWidths, isSftp)

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-rowcount={entries.length}
      aria-multiselectable="true"
      className="h-full overflow-auto"
      onMouseDown={onMouseDown}
    >
      <div style={{ height: totalSize, position: 'relative', minWidth: totalWidth }}>
        {virtualRows.map((row) => {
          const file = entries[row.index]
          if (!file) return null
          return (
            <div
              key={row.key}
              role="row"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: rowHeight,
                transform: `translateY(${row.start}px)`,
              }}
            >
              <FileListItem
                sessionId={sessionId}
                thumbnailService={thumbnailService}
                file={file}
                columnWidths={columnWidths}
                isSelected={
                  selection.isSelected(file.absolutePath) || dragSelection.has(file.absolutePath)
                }
                isCut={cutSelection.has(file.absolutePath)}
                isPending={false}
                isHovered={false}
                isFocused={selection.focusedPath === file.absolutePath}
                isBookmarked={bookmarkedPaths.has(file.absolutePath)}
                rowHeight={rowHeight}
                isSftp={isSftp}
                dragMove={dragMove}
                isDragging={dragMove.draggingPaths.has(file.absolutePath)}
                dropState={dropStateOf(dragMove.dropTarget, file.absolutePath)}
                onHover={onHover}
                onClick={(e) => {
                  selection.select(file.absolutePath, {
                    ctrl: e.ctrlKey || e.metaKey,
                    shift: e.shiftKey,
                  })
                  e.currentTarget.focus()
                }}
                onDoubleClick={() => onActivate(file)}
                onContextMenu={() => onContextMenu(file)}
                onFocus={() => selection.focus(file.absolutePath)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default FileList
