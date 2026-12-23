import { FileImage } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { IMAGE_THUMBNAIL_HIGH_PRIORITY_RADIUS } from '@shared/constants/image.js'
import type { ImageDecoderInfo } from '../utils/decoder-info.js'
import type { ThumbnailService } from '../utils/thumbnail-service.js'
import { cn } from '../../../utils/index.js'
import { useThumbnail } from '../hooks/use-thumbnail.js'
import { ImageInfoPanel } from './ImageInfoPanel.js'

interface ImageSidebarProps {
  sessionId: string
  files: FileInfo[]
  activeIndex: number
  activeFile: FileInfo
  dimensions: { width: number; height: number } | null
  decoderInfo: ImageDecoderInfo | null
  onSelect: (index: number) => void
  thumbnailService: ThumbnailService
}

interface ImageSidebarRowProps {
  sessionId: string
  file: FileInfo
  index: number
  activeIndex: number
  onSelect: (index: number) => void
  thumbnailService: ThumbnailService
}

const ImageSidebarRow = ({
  sessionId,
  file,
  index,
  activeIndex,
  onSelect,
  thumbnailService,
}: ImageSidebarRowProps) => {
  const active = index === activeIndex
  const highPriority = Math.abs(index - activeIndex) <= IMAGE_THUMBNAIL_HIGH_PRIORITY_RADIUS
  const thumbnail = useThumbnail(thumbnailService, sessionId, file, highPriority)

  return (
    <li>
      <button
        type="button"
        data-testid="image-sidebar-item"
        data-active={active ? 'true' : undefined}
        aria-current={active ? 'true' : undefined}
        onClick={() => onSelect(index)}
        className={cn(
          'flex w-full items-center gap-2.5 border-l-2 py-1.5 pl-2.5 pr-4 text-left',
          'transition-colors duration-150 focus-visible:bg-hover focus-visible:outline-none',
          'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          active ? 'border-l-accent bg-selected' : 'border-l-transparent hover:bg-hover',
        )}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[4px] border border-border bg-glass-bg">
          {thumbnail.status === 'ready' ? (
            <img
              src={thumbnail.dataUrl}
              alt=""
              draggable={false}
              className="h-full w-full object-contain"
            />
          ) : (
            <FileImage className="h-4 w-4 text-text-muted" aria-hidden="true" />
          )}
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[13px]',
            active ? 'font-medium text-accent' : 'text-text',
          )}
          title={file.name}
        >
          {file.name}
        </span>
      </button>
    </li>
  )
}

export const ImageSidebar = ({
  sessionId,
  files,
  activeIndex,
  activeFile,
  dimensions,
  decoderInfo,
  onSelect,
  thumbnailService,
}: ImageSidebarProps) => {
  const { t } = useTranslation()
  const listRef = useRef<HTMLDivElement>(null)
  const total = String(files.length).padStart(2, '0')
  const current = String(activeIndex + 1).padStart(2, '0')

  useEffect(() => {
    const active = listRef.current?.querySelector('[data-active="true"]')
    if (active instanceof HTMLElement && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' })
    }
  }, [activeIndex])

  return (
    <aside data-testid="image-sidebar" className="flex h-full min-w-0 flex-col bg-bg-secondary">
      <div className="shrink-0 cursor-move px-4 pb-1 pr-20 pt-4">
        <Dialog.Title asChild>
          <h2
            className="min-w-0 truncate text-[15px] font-semibold tracking-[-0.01em] text-text"
            title={activeFile.name}
          >
            {activeFile.name}
          </h2>
        </Dialog.Title>
      </div>

      <ImageInfoPanel file={activeFile} dimensions={dimensions} decoderInfo={decoderInfo} />

      <div className="mx-4 h-px shrink-0 bg-border" />

      <div className="flex shrink-0 items-baseline justify-between gap-2 px-4 pb-1.5 pt-3">
        <h3 className="text-xs font-medium text-text-muted">{t(($) => $.imageViewer.listTitle)}</h3>
        <span
          data-testid="image-position"
          aria-hidden="true"
          className="text-xs tabular-nums text-text-muted"
        >
          {current} / {total}
        </span>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto pb-2">
        <ul>
          {files.map((file, index) => (
            <ImageSidebarRow
              key={`${file.absolutePath}:${file.modifyTime}:${file.size}`}
              sessionId={sessionId}
              file={file}
              index={index}
              activeIndex={activeIndex}
              onSelect={onSelect}
              thumbnailService={thumbnailService}
            />
          ))}
        </ul>
      </div>
    </aside>
  )
}
