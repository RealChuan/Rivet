import type React from 'react'
import { Star } from 'lucide-react'
import type { FileInfo } from '@shared/types/index.js'
import { ICON_SIZE, type IconSize } from '@shared/constants/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import type { FileDragMove } from '../hooks/use-file-drag-move.js'
import { cn } from '../../../utils/index.js'
import { useFileItemDrag } from '../hooks/use-file-item-drag.js'
import { FILE_DRAG_SOURCE_ATTR, fileItemDataAttrs } from '../utils/data-attributes.js'
import { ICON_CELL_GAP } from '../virtualization/layout.js'
import { FileThumbnail } from './FileThumbnail.js'
import HighlightedName from './HighlightedName.js'

const ICON_SIZE_CLASS: Record<IconSize, { thumbnail: string; icon: string }> = {
  [ICON_SIZE.SMALL]: { thumbnail: 'size-10', icon: 'size-10' },
  [ICON_SIZE.MEDIUM]: { thumbnail: 'size-14', icon: 'size-14' },
  [ICON_SIZE.LARGE]: { thumbnail: 'size-24', icon: 'size-24' },
}

interface FileIconsItemProps {
  sessionId: string
  thumbnailService: ThumbnailService
  file: FileInfo
  iconSize: IconSize
  isSelected: boolean
  isCut: boolean
  isFocused: boolean
  isBookmarked: boolean
  highlightQuery?: string | undefined
  width: number
  height: number
  dragMove: FileDragMove
  onSelect: (e: React.MouseEvent<HTMLElement>) => void
  onActivate: () => void
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void
  onFocus: () => void
}

export const FileIconsItem = ({
  sessionId,
  thumbnailService,
  file,
  iconSize,
  isSelected,
  isCut,
  isFocused,
  isBookmarked,
  highlightQuery,
  width,
  height,
  dragMove,
  onSelect,
  onActivate,
  onContextMenu,
  onFocus,
}: FileIconsItemProps) => {
  const sizeClass = ICON_SIZE_CLASS[iconSize]
  const drag = useFileItemDrag(dragMove, file)

  return (
    <div
      role="gridcell"
      aria-selected={isSelected}
      tabIndex={isFocused ? 0 : -1}
      {...fileItemDataAttrs(file)}
      className={cn(
        'flex flex-col items-center justify-center gap-2 p-2 m-1 rounded-md select-none transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:-outline-offset-2',
        isSelected ? 'bg-selected text-accent' : 'bg-transparent text-text hover:bg-hover',
        (isCut || drag.isDragging) && 'opacity-50',
        drag.dropState === 'allowed' && 'bg-accent-light ring-1 ring-inset ring-accent/60',
        drag.dropState === 'forbidden' && 'bg-danger-light ring-1 ring-inset ring-danger/50',
      )}
      // 单元盒比栅格槽位小一圈，外侧 m-1（4px）与相邻项合成 ICON_CELL_GAP，横纵间距一致。
      style={{ width: width - ICON_CELL_GAP, height: height - ICON_CELL_GAP }}
      onClick={onSelect}
      onDoubleClick={onActivate}
      onContextMenu={onContextMenu}
      onFocus={onFocus}
      title={file.name}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
      onDragOver={drag.onDragOver}
      onDragLeave={drag.onDragLeave}
      onDrop={drag.onDrop}
    >
      <div draggable {...FILE_DRAG_SOURCE_ATTR}>
        <FileThumbnail
          sessionId={sessionId}
          file={file}
          thumbnailService={thumbnailService}
          thumbnailClassName={sizeClass.thumbnail}
          iconClassName={sizeClass.icon}
        />
      </div>
      <div className="flex items-center justify-center gap-1 w-full min-w-0">
        <span className="text-xs/tight min-w-0 truncate" draggable {...FILE_DRAG_SOURCE_ATTR}>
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
    </div>
  )
}

export default FileIconsItem
