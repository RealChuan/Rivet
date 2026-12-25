import type React from 'react'
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { ERROR_CODE, IMAGE_VIEW_WHEEL_ZOOM_SENSITIVITY } from '@shared/constants/index.js'
import type { ImageLoadState } from '../hooks/use-image-load.js'
import { LoaderIcon } from '../../../components/common/index.js'
import { resolveErrorCodeMessage } from '../../../i18n/error-message.js'
import {
  renderedImageBox,
  type ViewportPoint,
  type ViewportSize,
  type ViewportTransform,
} from '../utils/viewport.js'

interface ImageViewerStageProps {
  stageRef: React.RefObject<HTMLDivElement | null>
  url: string
  file: FileInfo
  load: ImageLoadState
  transform: ViewportTransform
  effectiveScale: number
  stageSize: ViewportSize
  canPan: boolean
  showNavigation: boolean
  canPrev: boolean
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  onRetry: () => void
  onZoomAt: (factor: number, anchor: ViewportPoint) => void
  onPanBy: (deltaX: number, deltaY: number) => void
  onToggleDoubleClick: () => void
  onImageLoaded: (width: number, height: number) => void
}

interface DragState {
  pointerId: number
  lastX: number
  lastY: number
}

const IMAGE_CHECKERBOARD =
  'repeating-conic-gradient(var(--viewer-checker-a) 0% 25%, var(--viewer-checker-b) 0% 50%)'
/** 棋盘格单格 24px；bitmap 填充整个舞台，缩放图片时格子保持固定 */
const STAGE_CHECKER_SIZE = '48px 48px'

const NAV_BUTTON_CLASS =
  'absolute top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-glass-border bg-glass-bg/85 text-text-muted shadow-sm backdrop-blur-md transition-colors duration-150 hover:bg-glass-bg hover:text-text disabled:pointer-events-none disabled:opacity-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring'

export const ImageViewerStage = ({
  stageRef,
  url,
  file,
  load,
  transform,
  effectiveScale,
  stageSize,
  canPan,
  showNavigation,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onRetry,
  onZoomAt,
  onPanBy,
  onToggleDoubleClick,
  onImageLoaded,
}: ImageViewerStageProps) => {
  const { t } = useTranslation()
  const dragRef = useRef<DragState | null>(null)
  const pointerDownCountRef = useRef(0)
  const [isDragging, setIsDragging] = useState(false)
  const [lastLoadedUrl, setLastLoadedUrl] = useState<string | null>(null)

  // 打开时把焦点落在舞台上，避免 Radix 自动聚焦第一个可用按钮而出现焦点环
  useEffect(() => {
    stageRef.current?.focus({ preventScroll: true })
  }, [stageRef])

  useEffect(() => {
    const element = stageRef.current
    if (!element) return

    const handleWheel = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const anchor = {
        x: event.clientX - rect.left - rect.width / 2,
        y: event.clientY - rect.top - rect.height / 2,
      }
      onZoomAt(Math.exp(-event.deltaY * IMAGE_VIEW_WHEEL_ZOOM_SENSITIVITY), anchor)
    }

    element.addEventListener('wheel', handleWheel, { passive: false })
    return () => element.removeEventListener('wheel', handleWheel)
  }, [stageRef, onZoomAt])

  const handleLoad = (event: React.SyntheticEvent<HTMLImageElement>): void => {
    setLastLoadedUrl(url)
    load.onLoad(event)
    onImageLoaded(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)
  }

  const endDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (drag?.pointerId !== event.pointerId) return
    dragRef.current = null
    setIsDragging(false)
    if (typeof event.currentTarget.hasPointerCapture === 'function') {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    }
  }

  const imageBox =
    load.status === 'loaded'
      ? renderedImageBox(
          transform,
          { width: load.width, height: load.height },
          effectiveScale,
          stageSize,
          window.devicePixelRatio || 1,
        )
      : null

  return (
    <div
      ref={stageRef}
      data-testid="image-viewer-stage"
      tabIndex={-1}
      className="relative min-h-0 flex-1 select-none overflow-hidden outline-none"
      style={{
        backgroundImage: IMAGE_CHECKERBOARD,
        backgroundSize: STAGE_CHECKER_SIZE,
        touchAction: 'none',
        cursor: canPan ? (isDragging ? 'grabbing' : 'grab') : 'default',
      }}
      onDoubleClick={(event) => {
        // 从联系表双击图片进入单图时，第二次点击会落到刚挂载的舞台上；
        // 只有两次 pointerdown 都发生在舞台内才算一次有效的舞台双击。
        const hasStageDoubleClick = pointerDownCountRef.current >= 2
        pointerDownCountRef.current = 0
        if (hasStageDoubleClick && load.status === 'loaded') onToggleDoubleClick()
        event.stopPropagation()
      }}
      onPointerDown={(event) => {
        event.stopPropagation()
        pointerDownCountRef.current += 1
        if (event.button !== 0 || !canPan) return
        dragRef.current = {
          pointerId: event.pointerId,
          lastX: event.clientX,
          lastY: event.clientY,
        }
        setIsDragging(true)
        if (typeof event.currentTarget.setPointerCapture === 'function') {
          event.currentTarget.setPointerCapture(event.pointerId)
        }
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current
        if (drag?.pointerId !== event.pointerId) return
        const deltaX = event.clientX - drag.lastX
        const deltaY = event.clientY - drag.lastY
        drag.lastX = event.clientX
        drag.lastY = event.clientY
        if (deltaX !== 0 || deltaY !== 0) onPanBy(deltaX, deltaY)
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {load.status === 'loading' && lastLoadedUrl && lastLoadedUrl !== url && (
        <img
          src={lastLoadedUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute left-1/2 top-1/2 max-h-none max-w-none -translate-1/2 opacity-45"
        />
      )}

      <img
        key={url}
        data-testid="image-viewer-image"
        src={url}
        alt={file.name}
        draggable={false}
        decoding="async"
        onLoad={handleLoad}
        onError={load.onError}
        className="absolute left-0 top-0 max-h-none max-w-none select-none transition-opacity duration-150"
        style={{
          opacity: load.status === 'loaded' ? 1 : 0,
          width: imageBox ? `${imageBox.width}px` : undefined,
          height: imageBox ? `${imageBox.height}px` : undefined,
          transform: imageBox
            ? `translate(${imageBox.left}px, ${imageBox.top}px) rotate(${transform.rotation}deg)`
            : `rotate(${transform.rotation}deg)`,
          transformOrigin: 'center center',
        }}
      />

      {load.status === 'loading' && (
        <>
          <div className="absolute inset-x-0 top-0 h-px overflow-hidden bg-accent/10">
            <div className="h-full w-1/3 animate-progress-indeterminate bg-accent/60" />
          </div>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex items-center gap-2 rounded-md border border-glass-border bg-glass-bg/90 px-2.5 py-1.5 text-xs text-text-muted shadow-sm backdrop-blur-sm">
              <LoaderIcon className="size-3.5" />
              <span>{t(($) => $.imageViewer.loading)}</span>
            </div>
          </div>
        </>
      )}

      {load.status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
          <ImageOff className="size-7 text-text-muted" aria-hidden="true" />
          <p className="text-xs text-text">
            {resolveErrorCodeMessage(t, ERROR_CODE.IMAGE_LOAD_FAILED)}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="flex h-7 items-center rounded-md border border-border bg-glass-bg px-2.5 text-xs font-medium text-text transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            {t(($) => $.imageViewer.retry)}
          </button>
        </div>
      )}

      {showNavigation && (
        <>
          <button
            type="button"
            onClick={onPrev}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            disabled={!canPrev}
            aria-label={t(($) => $.imageViewer.previous)}
            title={t(($) => $.imageViewer.previous)}
            className={`${NAV_BUTTON_CLASS} left-4`}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onNext}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            disabled={!canNext}
            aria-label={t(($) => $.imageViewer.next)}
            title={t(($) => $.imageViewer.next)}
            className={`${NAV_BUTTON_CLASS} right-4`}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  )
}
