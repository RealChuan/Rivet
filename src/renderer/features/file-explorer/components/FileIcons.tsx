import type { VirtualItem } from '@tanstack/react-virtual'
import type React from 'react'
import type { RefObject } from 'react'
import type { IconSize } from '@shared/constants/index.js'
import type { FileInfo } from '@shared/types/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import type { FileDragMove } from '../hooks/use-file-drag-move.js'
import type { FileViewRow } from '../virtualization/rows.js'
import { type SelectionModel, selectFileItem } from '../hooks/use-selection.js'
import FileIconsItem from './FileIconsItem.js'
import FileViewGroupHeader from './FileViewGroupHeader.js'

interface FileIconsProps {
  sessionId: string
  thumbnailService: ThumbnailService
  rows: FileViewRow[]
  virtualRows: VirtualItem[]
  totalHeight: number
  columns: number
  iconSize: IconSize
  selection: SelectionModel
  /** 框选过程中实时覆盖的条目，松手后才写回 selection */
  dragSelection: ReadonlySet<string>
  /** 剪切中的条目，置灰显示 */
  cutSelection: ReadonlySet<string>
  /** 已加书签的条目，图标右上角显示书签标记 */
  bookmarkedPaths: ReadonlySet<string>
  /** 远程内拖拽移动 */
  dragMove: FileDragMove
  highlightQuery?: string | undefined
  scrollRef: RefObject<HTMLDivElement | null>
  containerWidth: number
  onActivate: (file: FileInfo) => void
  onContextMenu: (file: FileInfo) => void
  onToggleGroup: (groupKey: string) => void
  onMouseDown: (e: React.MouseEvent) => void
}

export const FileIcons = ({
  sessionId,
  thumbnailService,
  rows,
  virtualRows,
  totalHeight,
  columns,
  iconSize,
  selection,
  dragSelection,
  cutSelection,
  bookmarkedPaths,
  dragMove,
  highlightQuery,
  scrollRef,
  containerWidth,
  onActivate,
  onContextMenu,
  onToggleGroup,
  onMouseDown,
}: FileIconsProps) => {
  const cellWidth = columns > 0 ? containerWidth / columns : containerWidth

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-rowcount={rows.length}
      aria-multiselectable="true"
      className="h-full overflow-auto"
      onMouseDown={onMouseDown}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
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

          return (
            <div key={row.key} role="row" style={{ ...rowStyle, display: 'flex' }}>
              {row.entries.map(({ file }) => (
                <FileIconsItem
                  key={file.absolutePath}
                  sessionId={sessionId}
                  thumbnailService={thumbnailService}
                  file={file}
                  iconSize={iconSize}
                  isSelected={
                    selection.isSelected(file.absolutePath) || dragSelection.has(file.absolutePath)
                  }
                  isCut={cutSelection.has(file.absolutePath)}
                  isFocused={selection.focusedPath === file.absolutePath}
                  isBookmarked={bookmarkedPaths.has(file.absolutePath)}
                  highlightQuery={highlightQuery}
                  width={cellWidth}
                  height={row.height}
                  dragMove={dragMove}
                  onSelect={(e) => selectFileItem(e, selection, file.absolutePath)}
                  onActivate={() => onActivate(file)}
                  onContextMenu={() => onContextMenu(file)}
                  onFocus={() => selection.focus(file.absolutePath)}
                />
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default FileIcons
