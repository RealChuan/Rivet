import type React from 'react'
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { ERROR_CODE, IMAGE_VIEW_WHEEL_ZOOM_SENSITIVITY } from '@shared/constants/index.js'
import type { ImageLoadState } from '../hooks/use-image-load.js'
import type { ViewportPoint, ViewportTransform } from '../utils/viewport.js'
import { LoaderIcon } from '../../../components/common/index.js'
import { resolveErrorCodeMessage } from '../../../i18n/error-message.js'

interface ImageViewerStageProps {
  stageRef: React.RefObject<HTMLDivElement | null>
  url: string
  file: FileInfo
  load: ImageLoadState
  transform: ViewportTransform
  effectiveScale: number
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
}

interface DragState {
  pointerId: number
  lastX: number
  lastY: number
}

const STAGE_BACKGROUND =
  'radial-gradient(ellipse at 50% 46%, var(--viewer-stage-from) 0%, var(--viewer-stage-via) 48%, var(--viewer-stage-to) 100%)'

const IMAGE_CHECKERBOARD =
  'repeating-conic-gradient(var(--viewer-checker-a) 0% 25%, var(--viewer-checker-b) 0% 50%)'

export const ImageViewerStage = ({
  stageRef,
  url,
  file,
  load,
  transform,
  effectiveScale,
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
}: ImageViewerStageProps) => {
  const { t } = useTranslation()
  const dragRef = useRef<DragState | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [lastLoadedUrl, setLastLoadedUrl] = useState<string | null>(null)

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

  return (
    <div
      ref={stageRef}
      data-testid="image-viewer-stage"
      data-floating-dialog-no-drag
      className="relative min-h-0 flex-1 select-none overflow-hidden"
      style={{
        background: STAGE_BACKGROUND,
        touchAction: 'none',
        cursor: canPan ? (isDragging ? 'grabbing' : 'grab') : 'default',
      }}
      onDoubleClick={(event) => {
        if (load.status === 'loaded') onToggleDoubleClick()
        event.stopPropagation()
      }}
      onPointerDown={(event) => {
        event.stopPropagation()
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
          className="pointer-events-none absolute left-1/2 top-1/2 max-h-none max-w-none -translate-x-1/2 -translate-y-1/2 opacity-45"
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
        className="absolute left-1/2 top-1/2 max-h-none max-w-none select-none transition-opacity duration-150"
        style={{
          opacity: load.status === 'loaded' ? 1 : 0,
          transform: `translate(-50%, -50%) translate(${transform.offsetX}px, ${transform.offsetY}px) rotate(${transform.rotation}deg) scale(${effectiveScale})`,
          transformOrigin: 'center center',
          backgroundImage: IMAGE_CHECKERBOARD,
          backgroundSize: '16px 16px',
        }}
      />

      {load.status === 'loading' && (
        <>
          <div className="absolute inset-x-0 top-0 h-px overflow-hidden bg-accent/15">
            <div className="h-full w-1/3 animate-progress-indeterminate bg-accent/70" />
          </div>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex items-center gap-2 rounded-lg border border-glass-border bg-glass-bg/90 px-3 py-1.5 text-xs text-text-muted shadow-sm backdrop-blur-sm">
              <LoaderIcon className="h-3.5 w-3.5" />
              <span>{t(($) => $.imageViewer.loading)}</span>
            </div>
          </div>
        </>
      )}

      {load.status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
          <ImageOff className="h-8 w-8 text-text-muted" aria-hidden="true" />
          <p className="text-sm text-text">
            {resolveErrorCodeMessage(t, ERROR_CODE.IMAGE_LOAD_FAILED)}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="flex h-8 items-center rounded-lg border border-border bg-glass-bg px-3 text-xs font-medium text-text transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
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
            className="absolute left-4 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-glass-border bg-glass-bg text-text shadow-sm backdrop-blur-md transition-opacity duration-150 hover:bg-bg-secondary disabled:pointer-events-none disabled:opacity-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onNext}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            disabled={!canNext}
            aria-label={t(($) => $.imageViewer.next)}
            title={t(($) => $.imageViewer.next)}
            className="absolute right-4 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-glass-border bg-glass-bg text-text shadow-sm backdrop-blur-md transition-opacity duration-150 hover:bg-bg-secondary disabled:pointer-events-none disabled:opacity-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  )
}
