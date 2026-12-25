import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import { useThumbnail } from '../../../hooks/index.js'
import { cn } from '../../../utils/index.js'
import { useElementSize } from '../hooks/use-element-size.js'
import {
  GALLERY_DEFAULT_ASPECT_RATIO,
  GALLERY_FALLBACK_HEIGHT,
  computeGalleryLayout,
  normalizeAspectRatio,
  visibleGalleryRows,
} from '../utils/gallery-layout.js'
import { ThumbnailStatus } from './ThumbnailStatus.js'

interface ImageGalleryProps {
  sessionId: string
  files: FileInfo[]
  activeIndex: number
  thumbnailService: ThumbnailService
  onOpen: (index: number) => void
}

interface ImageGalleryTileProps {
  sessionId: string
  file: FileInfo
  index: number
  active: boolean
  left: number
  width: number
  imageHeight: number
  highPriority: boolean
  thumbnailService: ThumbnailService
  onOpen: (index: number) => void
  onRatio: (path: string, ratio: number) => void
}

const ImageGalleryTile = ({
  sessionId,
  file,
  index,
  active,
  left,
  width,
  imageHeight,
  highPriority,
  thumbnailService,
  onOpen,
  onRatio,
}: ImageGalleryTileProps) => {
  const thumbnail = useThumbnail(thumbnailService, sessionId, file, highPriority)

  const applyRatio = (image: HTMLImageElement): void => {
    if (image.naturalWidth > 0 && image.naturalHeight > 0) {
      onRatio(file.absolutePath, image.naturalWidth / image.naturalHeight)
    }
  }

  return (
    <button
      type="button"
      id={`image-gallery-item-${index}`}
      role="option"
      aria-selected={active}
      data-testid="image-gallery-item"
      data-active={active ? 'true' : undefined}
      title={file.name}
      onClick={() => onOpen(index)}
      className="group absolute top-0 flex flex-col rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      style={{ left, width }}
    >
      <span
        className={cn(
          'flex w-full items-center justify-center overflow-hidden rounded-sm bg-bg-secondary',
          active ? 'ring-2 ring-accent' : 'group-hover:ring-1 group-hover:ring-border',
        )}
        style={{ height: imageHeight }}
      >
        {thumbnail.status === 'ready' ? (
          <img
            src={thumbnail.dataUrl}
            alt=""
            draggable={false}
            onLoad={(event) => applyRatio(event.currentTarget)}
            className="size-full select-none object-contain"
          />
        ) : (
          <ThumbnailStatus status={thumbnail.status} iconClassName="h-5 w-5" />
        )}
      </span>
      <span className="mt-1 flex h-5 items-center gap-1.5 text-2xs/5">
        <span
          data-testid="image-gallery-number"
          aria-hidden="true"
          className={cn('shrink-0 tabular-nums', active ? 'text-text' : 'text-text-muted')}
        >
          {String(index + 1).padStart(2, '0')}
        </span>
        <span
          className={cn('min-w-0 truncate', active ? 'font-medium text-text' : 'text-text-muted')}
        >
          {file.name}
        </span>
      </span>
    </button>
  )
}

export const ImageGallery = ({
  sessionId,
  files,
  activeIndex,
  thumbnailService,
  onOpen,
}: ImageGalleryProps) => {
  const { t } = useTranslation()
  const scrollRef = useRef<HTMLDivElement>(null)
  const size = useElementSize(scrollRef)
  const [scrollTop, setScrollTop] = useState(0)
  const [ratios, setRatios] = useState<Record<string, number>>({})

  const layout = useMemo(() => {
    const aspectRatios = files.map(
      (file) => ratios[file.absolutePath] ?? GALLERY_DEFAULT_ASPECT_RATIO,
    )
    return computeGalleryLayout(aspectRatios, size.width)
  }, [files, ratios, size.width])

  const viewportHeight = size.height > 0 ? size.height : GALLERY_FALLBACK_HEIGHT
  const rows = useMemo(
    () => visibleGalleryRows(layout.rows, scrollTop, viewportHeight),
    [layout.rows, scrollTop, viewportHeight],
  )

  const layoutRef = useRef(layout)
  useEffect(() => {
    layoutRef.current = layout
  }, [layout])

  useEffect(() => {
    scrollRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const row = layoutRef.current.rows.find((entry) =>
      entry.items.some((item) => item.index === activeIndex),
    )
    if (!row) return
    const viewHeight = element.clientHeight > 0 ? element.clientHeight : GALLERY_FALLBACK_HEIGHT
    const targetTop = Math.max(0, row.top - Math.max(0, (viewHeight - row.height) / 2))
    if (typeof element.scrollTo === 'function') {
      element.scrollTo({ top: targetTop })
    } else {
      element.scrollTop = targetTop
    }
  }, [activeIndex])

  const handleRatio = useCallback((path: string, ratio: number) => {
    const normalized = normalizeAspectRatio(ratio)
    setRatios((previous) => {
      const current = previous[path]
      if (current !== undefined && Math.abs(current - normalized) < 0.001) return previous
      return { ...previous, [path]: normalized }
    })
  }, [])

  const activeFile = files[activeIndex]

  return (
    <div
      ref={scrollRef}
      data-testid="image-gallery"
      role="listbox"
      aria-label={t(($) => $.imageViewer.listTitle)}
      aria-activedescendant={activeFile ? `image-gallery-item-${activeIndex}` : undefined}
      tabIndex={-1}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      className="min-h-0 flex-1 overflow-y-auto bg-bg-secondary outline-none motion-safe:animate-viewer-enter"
    >
      <div className="relative w-full" style={{ height: layout.totalHeight }}>
        {rows.map((row) => {
          const nearViewport =
            row.top + row.height >= scrollTop - row.imageHeight &&
            row.top <= scrollTop + viewportHeight + row.imageHeight
          return (
            <div
              key={row.index}
              className="absolute left-0 top-0 w-full"
              style={{ height: row.height, transform: `translateY(${row.top}px)` }}
            >
              {row.items.map((item) => {
                const file = files[item.index]
                if (!file) return null
                return (
                  <ImageGalleryTile
                    key={`${file.absolutePath}:${file.modifyTime}:${file.size}`}
                    sessionId={sessionId}
                    file={file}
                    index={item.index}
                    active={item.index === activeIndex}
                    left={item.left}
                    width={item.width}
                    imageHeight={row.imageHeight}
                    highPriority={nearViewport}
                    thumbnailService={thumbnailService}
                    onOpen={onOpen}
                    onRatio={handleRatio}
                  />
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
