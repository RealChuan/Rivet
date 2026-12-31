import type React from 'react'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { FILE_TYPE } from '@shared/constants/index.js'
import { type FileInfo } from '@shared/types/index.js'
import { fileKindOf, formatDate, formatFileSize } from '@shared/utils/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import type { FileDragMove } from '../hooks/use-file-drag-move.js'
import { cn } from '../../../utils/index.js'
import { computeTotalWidth, type ColumnWidths } from '../hooks/use-column-resizing.js'
import { useFileItemDrag } from '../hooks/use-file-item-drag.js'
import { FILE_DRAG_SOURCE_ATTR, fileItemDataAttrs } from '../utils/data-attributes.js'
import { fileKindLabelOf } from '../utils/file-kind-label.js'
import { FileThumbnail } from './FileThumbnail.js'
import HighlightedName from './HighlightedName.js'

interface FileDetailsItemProps {
  sessionId: string
  thumbnailService: ThumbnailService
  file: FileInfo
  columnWidths: ColumnWidths
  isSelected: boolean
  isCut: boolean
  isFocused: boolean
  isBookmarked: boolean
  highlightQuery?: string | undefined
  rowHeight: number
  isSftp: boolean
  dragMove: FileDragMove
  onClick: (e: React.MouseEvent<HTMLElement>) => void
  onDoubleClick: () => void
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void
  onFocus: () => void
}

export const FileDetailsItem = ({
  sessionId,
  thumbnailService,
  file,
  columnWidths,
  isSelected,
  isCut,
  isFocused,
  isBookmarked,
  highlightQuery,
  rowHeight,
  isSftp,
  dragMove,
  onClick,
  onDoubleClick,
  onContextMenu,
  onFocus,
}: FileDetailsItemProps) => {
  const { t, i18n } = useTranslation()
  const lng = i18n.language
  const totalWidth = computeTotalWidth(columnWidths, isSftp)
  const kindLabel = fileKindLabelOf(t, fileKindOf(file))
  const drag = useFileItemDrag(dragMove, file)

  const sizeContent = file.type === FILE_TYPE.FILE ? formatFileSize(file.size ?? 0, lng) : '-'
  const modifyTimeContent = formatDate(file.modifyTime ?? 0, lng)
  // 已选中的条目整行可拖；未选中时只有名称列可拖，其余列留给框选（资源管理器行为）。
  const rowDragProps = isSelected ? { draggable: true, ...FILE_DRAG_SOURCE_ATTR } : {}

  return (
    <div
      role="gridcell"
      aria-selected={isSelected}
      tabIndex={isFocused ? 0 : -1}
      data-testid="file-row"
      {...fileItemDataAttrs(file)}
      {...rowDragProps}
      className={cn(
        'flex items-center border-b border-border min-w-full box-border relative select-none transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:-outline-offset-2',
        isSelected
          ? 'bg-selected border-l-2 border-l-accent text-accent'
          : 'border-l-2 border-l-transparent text-text hover:bg-hover',
        (isCut || drag.isDragging) && 'opacity-50',
        drag.dropState === 'allowed' && 'bg-accent-light ring-1 ring-inset ring-accent/60',
        drag.dropState === 'forbidden' && 'bg-danger-light ring-1 ring-inset ring-danger/50',
      )}
      style={{ height: rowHeight, minWidth: totalWidth }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onFocus={onFocus}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
      onDragOver={drag.onDragOver}
      onDragLeave={drag.onDragLeave}
      onDrop={drag.onDrop}
    >
      <div
        className="flex items-center gap-2.5 min-w-0 h-full"
        style={{ width: columnWidths.name }}
        title={file.name}
        draggable
        {...FILE_DRAG_SOURCE_ATTR}
      >
        <div className="flex w-9 shrink-0 items-center justify-center">
          <FileThumbnail
            sessionId={sessionId}
            file={file}
            thumbnailService={thumbnailService}
            thumbnailClassName="size-6"
            iconClassName="size-4"
          />
        </div>
        <span className="text-sm truncate">
          <HighlightedName name={file.name} query={highlightQuery} />
        </span>
        {isBookmarked && (
          <Star
            aria-hidden="true"
            data-testid="bookmark-star"
            className="size-3 shrink-0 fill-current text-accent stroke-current stroke-2"
          />
        )}
      </div>
      <div className="w-1.5" />
      {isSftp && (
        <>
          <div
            className="min-w-0 overflow-hidden px-2.5 text-xs text-text-muted h-full flex items-center"
            style={{ width: columnWidths.permissions }}
            title={file.permissions ?? '-'}
          >
            <span className="truncate">{file.permissions ?? '-'}</span>
          </div>
          <div className="w-1.5" />
          <div
            className="min-w-0 overflow-hidden px-2.5 text-xs text-text-muted h-full flex items-center"
            style={{ width: columnWidths.owner }}
            title={file.owner ?? '-'}
          >
            <span className="truncate">{file.owner ?? '-'}</span>
          </div>
          <div className="w-1.5" />
        </>
      )}
      <div
        className="min-w-0 overflow-hidden px-2.5 text-xs text-text-muted h-full flex items-center"
        style={{ width: columnWidths.kind }}
        title={kindLabel}
      >
        <span className="truncate">{kindLabel}</span>
      </div>
      <div className="w-1.5" />
      <div
        className="min-w-0 overflow-hidden px-2.5 text-xs text-text-muted h-full flex items-center"
        style={{ width: columnWidths.size }}
        title={sizeContent}
      >
        <span className="truncate">{sizeContent}</span>
      </div>
      <div className="w-1.5" />
      <div
        className="min-w-0 overflow-hidden px-2.5 text-xs text-text-muted h-full flex items-center"
        style={{ width: columnWidths.modifyTime }}
        title={modifyTimeContent}
      >
        <span className="truncate">{modifyTimeContent}</span>
      </div>
    </div>
  )
}

export default FileDetailsItem
