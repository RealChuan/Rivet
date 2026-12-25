import type React from 'react'
import { Star } from 'lucide-react'
import type { FileInfo } from '@shared/types/index.js'
import { FILE_TYPE } from '@shared/constants/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import { cn } from '../../../utils/index.js'
import {
  FILE_DRAG_MIME,
  type FileDragMove,
  type FileDropState,
} from '../hooks/use-file-drag-move.js'
import { FILE_DRAG_SOURCE_ATTR, fileItemDataAttrs } from '../utils/data-attributes.js'
import { FILE_GRID_GAP } from '../virtualization/layout.js'
import { FileThumbnail } from './FileThumbnail.js'

interface FileGridItemProps {
  sessionId: string
  thumbnailService: ThumbnailService
  file: FileInfo
  isSelected: boolean
  isCut: boolean
  isFocused: boolean
  isBookmarked: boolean
  width: number
  height: number
  dragMove: FileDragMove
  isDragging: boolean
  /** 当前投放目标：可放置或禁止放置，两者用不同视觉表达 */
  dropState: FileDropState
  onSelect: (e: React.MouseEvent<HTMLElement>) => void
  onActivate: () => void
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void
  onFocus: () => void
}

export const FileGridItem = ({
  sessionId,
  thumbnailService,
  file,
  isSelected,
  isCut,
  isFocused,
  isBookmarked,
  width,
  height,
  dragMove,
  isDragging,
  dropState,
  onSelect,
  onActivate,
  onContextMenu,
  onFocus,
}: FileGridItemProps) => (
  <div
    role="gridcell"
    aria-selected={isSelected}
    tabIndex={isFocused ? 0 : -1}
    {...fileItemDataAttrs(file)}
    className={cn(
      'flex flex-col items-center justify-center gap-2 p-2 m-1 rounded-md select-none outline-none transition-colors duration-150',
      isSelected ? 'bg-selected text-accent' : 'bg-transparent text-text hover:bg-hover',
      (isCut || isDragging) && 'opacity-50',
      dropState === 'allowed' && 'bg-accent-light ring-1 ring-inset ring-accent/60',
      dropState === 'forbidden' && 'bg-danger-light ring-1 ring-inset ring-danger/50',
    )}
    // 单元盒比栅格槽位小一圈，外侧 m-1（4px）与相邻项合成 FILE_GRID_GAP，横纵间距一致。
    style={{ width: width - FILE_GRID_GAP, height: height - FILE_GRID_GAP }}
    onClick={onSelect}
    onDoubleClick={onActivate}
    onContextMenu={onContextMenu}
    onFocus={onFocus}
    title={file.name}
    onDragStart={(e) => dragMove.beginDrag(e, file)}
    onDragEnd={dragMove.endDrag}
    onDragOver={(e) => {
      if (file.type !== FILE_TYPE.DIRECTORY || !e.dataTransfer.types.includes(FILE_DRAG_MIME))
        return
      e.preventDefault()
      e.stopPropagation()
      // 放进自己被拖动的文件夹属于无效投放：光标显示禁止，同时给出红色提示。
      e.dataTransfer.dropEffect = dragMove.dragOver(file) ? 'move' : 'none'
    }}
    onDragLeave={() => {
      if (file.type === FILE_TYPE.DIRECTORY) dragMove.dragLeave()
    }}
    onDrop={(e) => {
      if (file.type !== FILE_TYPE.DIRECTORY) return
      e.preventDefault()
      e.stopPropagation()
      dragMove.dropOn(file)
    }}
  >
    <div draggable {...FILE_DRAG_SOURCE_ATTR}>
      <FileThumbnail
        sessionId={sessionId}
        file={file}
        thumbnailService={thumbnailService}
        thumbnailClassName="size-14"
        iconClassName="size-14"
      />
    </div>
    <div className="flex items-center justify-center gap-1 w-full min-w-0">
      <span className="text-xs/tight min-w-0 truncate" draggable {...FILE_DRAG_SOURCE_ATTR}>
        {file.name}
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

export default FileGridItem
