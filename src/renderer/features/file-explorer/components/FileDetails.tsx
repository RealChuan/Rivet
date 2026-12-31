import type { VirtualItem } from '@tanstack/react-virtual'
import type React from 'react'
import type { RefObject } from 'react'
import type { FileInfo } from '@shared/types/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import type { FileDragMove } from '../hooks/use-file-drag-move.js'
import type { FileViewRow } from '../virtualization/rows.js'
import { computeTotalWidth, type ColumnWidths } from '../hooks/use-column-resizing.js'
import { type SelectionModel, selectFileItem } from '../hooks/use-selection.js'
import FileDetailsItem from './FileDetailsItem.js'
import FileViewGroupHeader from './FileViewGroupHeader.js'

interface FileDetailsProps {
  sessionId: string
  thumbnailService: ThumbnailService
  rows: FileViewRow[]
  virtualRows: VirtualItem[]
  totalHeight: number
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
  highlightQuery?: string | undefined
  scrollRef: RefObject<HTMLDivElement | null>
  onActivate: (file: FileInfo) => void
  onContextMenu: (file: FileInfo) => void
  onToggleGroup: (groupKey: string) => void
  onMouseDown: (e: React.MouseEvent) => void
}

export const FileDetails = ({
  sessionId,
  thumbnailService,
  rows,
  virtualRows,
  totalHeight,
  columnWidths,
  isSftp,
  selection,
  dragSelection,
  cutSelection,
  bookmarkedPaths,
  dragMove,
  highlightQuery,
  scrollRef,
  onActivate,
  onContextMenu,
  onToggleGroup,
  onMouseDown,
}: FileDetailsProps) => {
  const totalWidth = computeTotalWidth(columnWidths, isSftp)

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-rowcount={rows.length}
      aria-multiselectable="true"
      className="h-full overflow-auto"
      onMouseDown={onMouseDown}
    >
      <div style={{ height: totalHeight, position: 'relative', minWidth: totalWidth }}>
        {virtualRows.map((virtualRow) => {
          const row = rows[virtualRow.index]
          if (!row) return null
          const rowStyle = {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: row.height,
            transform: `translateY(${row.top}px)`,
          } as const

          if (row.kind === 'group') {
            return (
              <div key={row.key} role="row" style={rowStyle}>
                <FileViewGroupHeader
                  label={row.label}
                  count={row.count}
                  collapsed={row.collapsed}
                  onToggleGroup={() => onToggleGroup(row.groupKey)}
                />
              </div>
            )
          }

          const entry = row.entries[0]
          if (!entry) return null
          const file = entry.file
          return (
            <div key={row.key} role="row" style={rowStyle}>
              <FileDetailsItem
                sessionId={sessionId}
                thumbnailService={thumbnailService}
                file={file}
                columnWidths={columnWidths}
                isSelected={
                  selection.isSelected(file.absolutePath) || dragSelection.has(file.absolutePath)
                }
                isCut={cutSelection.has(file.absolutePath)}
                isFocused={selection.focusedPath === file.absolutePath}
                isBookmarked={bookmarkedPaths.has(file.absolutePath)}
                highlightQuery={highlightQuery}
                rowHeight={row.height}
                isSftp={isSftp}
                dragMove={dragMove}
                onClick={(e) => selectFileItem(e, selection, file.absolutePath)}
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

export default FileDetails
