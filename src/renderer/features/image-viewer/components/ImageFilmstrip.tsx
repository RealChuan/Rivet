import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { IMAGE_THUMBNAIL_HIGH_PRIORITY_RADIUS } from '@shared/constants/image.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import { useThumbnail } from '../../../hooks/index.js'
import { cn } from '../../../utils/index.js'
import { useElementSize } from '../hooks/use-element-size.js'
import { ThumbnailStatus } from './ThumbnailStatus.js'

interface ImageFilmstripProps {
  sessionId: string
  files: FileInfo[]
  activeIndex: number
  thumbnailService: ThumbnailService
  onSelect: (index: number) => void
}

interface ImageFilmstripItemProps {
  sessionId: string
  file: FileInfo
  index: number
  activeIndex: number
  thumbnailService: ThumbnailService
  onSelect: (index: number) => void
}

const FILMSTRIP_PADDING = 12
const FILMSTRIP_ITEM_WIDTH = 64
const FILMSTRIP_ITEM_GAP = 4
const FILMSTRIP_ITEM_STRIDE = FILMSTRIP_ITEM_WIDTH + FILMSTRIP_ITEM_GAP
const FILMSTRIP_OVERSCAN_ITEMS = 3
const FILMSTRIP_FALLBACK_WIDTH = 960

const ImageFilmstripItem = ({
  sessionId,
  file,
  index,
  activeIndex,
  thumbnailService,
  onSelect,
}: ImageFilmstripItemProps) => {
  const active = index === activeIndex
  const highPriority = Math.abs(index - activeIndex) <= IMAGE_THUMBNAIL_HIGH_PRIORITY_RADIUS
  const thumbnail = useThumbnail(thumbnailService, sessionId, file, highPriority)

  return (
    <li
      className="absolute top-0 h-12"
      style={{ left: index * FILMSTRIP_ITEM_STRIDE, width: FILMSTRIP_ITEM_WIDTH }}
    >
      <button
        type="button"
        data-testid="image-filmstrip-item"
        data-active={active ? 'true' : undefined}
        aria-current={active ? 'true' : undefined}
        aria-label={file.name}
        title={file.name}
        onClick={() => onSelect(index)}
        className={cn(
          'relative flex h-12 w-16 items-center justify-center overflow-hidden rounded-sm border bg-bg-secondary',
          'transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2',
          'focus-visible:outline-focus-ring',
          active
            ? 'border-accent ring-2 ring-accent'
            : 'border-border hover:border-input-border-hover',
        )}
      >
        {thumbnail.status === 'ready' ? (
          <img
            src={thumbnail.dataUrl}
            alt=""
            draggable={false}
            className="size-full select-none object-contain"
          />
        ) : (
          <ThumbnailStatus status={thumbnail.status} />
        )}
        <span
          data-testid="image-filmstrip-number"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 right-0.5 rounded-sm bg-black/65 px-1 text-2xs/4 font-medium tabular-nums text-white"
        >
          {String(index + 1).padStart(2, '0')}
        </span>
      </button>
    </li>
  )
}

export const ImageFilmstrip = ({
  sessionId,
  files,
  activeIndex,
  thumbnailService,
  onSelect,
}: ImageFilmstripProps) => {
  const { t } = useTranslation()
  const stripRef = useRef<HTMLDivElement>(null)
  const size = useElementSize(stripRef)
  const [scrollLeft, setScrollLeft] = useState(0)

  const viewportWidth = size.width > 0 ? size.width : FILMSTRIP_FALLBACK_WIDTH
  const startIndex = Math.max(
    0,
    Math.floor(Math.max(0, scrollLeft - FILMSTRIP_PADDING) / FILMSTRIP_ITEM_STRIDE) -
      FILMSTRIP_OVERSCAN_ITEMS,
  )
  const endIndex = Math.min(
    files.length - 1,
    Math.ceil(Math.max(0, scrollLeft + viewportWidth - FILMSTRIP_PADDING) / FILMSTRIP_ITEM_STRIDE) +
      FILMSTRIP_OVERSCAN_ITEMS,
  )
  const visibleItems: Array<{ file: FileInfo; index: number }> = []
  for (let index = startIndex; index <= endIndex; index += 1) {
    const file = files[index]
    if (file) visibleItems.push({ file, index })
  }
  const trackWidth =
    files.length > 0 ? files.length * FILMSTRIP_ITEM_STRIDE - FILMSTRIP_ITEM_GAP : 0

  // 当前图可能尚未挂载（在窗口之外），直接按索引计算滚动目标。
  useEffect(() => {
    const element = stripRef.current
    if (!element) return
    const viewport = element.clientWidth
    if (viewport <= 0) return
    const itemCenter =
      FILMSTRIP_PADDING + activeIndex * FILMSTRIP_ITEM_STRIDE + FILMSTRIP_ITEM_WIDTH / 2
    const maxScroll = Math.max(0, element.scrollWidth - viewport)
    const target = Math.min(maxScroll, Math.max(0, itemCenter - viewport / 2))
    if (typeof element.scrollTo === 'function') element.scrollTo({ left: target })
    else element.scrollLeft = target
    setScrollLeft(target)
  }, [activeIndex])

  // 竖向滚轮转换为横向滚动，避免滚轮落在胶片条上时毫无反应。
  useEffect(() => {
    const element = stripRef.current
    if (!element) return

    const handleWheel = (event: WheelEvent): void => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      const maxScroll = element.scrollWidth - element.clientWidth
      if (maxScroll <= 0) return
      event.preventDefault()
      const next = Math.min(maxScroll, Math.max(0, element.scrollLeft + event.deltaY))
      element.scrollLeft = next
      setScrollLeft(next)
    }

    element.addEventListener('wheel', handleWheel, { passive: false })
    return () => element.removeEventListener('wheel', handleWheel)
  }, [])

  return (
    <div
      ref={stripRef}
      data-testid="image-filmstrip"
      onScroll={(event) => setScrollLeft(event.currentTarget.scrollLeft)}
      className="flex h-16 shrink-0 items-center overflow-x-auto border-t border-border bg-glass-bg px-3 scrollbar-none [&::-webkit-scrollbar]:hidden"
    >
      <ul
        className="relative h-12 shrink-0"
        style={{ width: trackWidth }}
        aria-label={t(($) => $.imageViewer.listTitle)}
      >
        {visibleItems.map(({ file, index }) => (
          <ImageFilmstripItem
            key={`${file.absolutePath}:${file.modifyTime}:${file.size}`}
            sessionId={sessionId}
            file={file}
            index={index}
            activeIndex={activeIndex}
            thumbnailService={thumbnailService}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </div>
  )
}
