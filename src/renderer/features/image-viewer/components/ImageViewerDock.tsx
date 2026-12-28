import type React from 'react'
import {
  Download,
  Film,
  GripHorizontal,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoaderIcon } from '../../../components/common/index.js'
import { IconButton } from '../../../components/ui/index.js'
import { cn } from '../../../utils/index.js'

interface ImageViewerDockProps {
  percentage: number
  isFit: boolean
  isActual: boolean
  disabled: boolean
  canZoomIn: boolean
  canZoomOut: boolean
  canSave: boolean
  saving: boolean
  saveDisabledReason: string | null
  canToggleFilmstrip: boolean
  filmstripOpen: boolean
  onToggleFilmstrip: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomTo: (percentage: number) => void
  onFit: () => void
  onActual: () => void
  onRotateLeft: () => void
  onRotateRight: () => void
  onSave: () => void
  onDelete?: (() => void) | undefined
  deleting: boolean
}

interface DockPosition {
  left: number
  top: number
}

interface DockDragState {
  pointerId: number
  startX: number
  startY: number
  originLeft: number
  originTop: number
}

const DIVIDER_CLASS = 'mx-1 h-4 w-px shrink-0 bg-border'

export const ImageViewerDock = ({
  percentage,
  isFit,
  isActual,
  disabled,
  canZoomIn,
  canZoomOut,
  canSave,
  saving,
  saveDisabledReason,
  canToggleFilmstrip,
  filmstripOpen,
  onToggleFilmstrip,
  onZoomIn,
  onZoomOut,
  onZoomTo,
  onFit,
  onActual,
  onRotateLeft,
  onRotateRight,
  onSave,
  onDelete,
  deleting,
}: ImageViewerDockProps) => {
  const { t } = useTranslation()
  const dockRef = useRef<HTMLDivElement>(null)
  const zoomButtonRef = useRef<HTMLButtonElement>(null)
  const restoreZoomFocusRef = useRef(false)
  const dragRef = useRef<DockDragState | null>(null)
  const [position, setPosition] = useState<DockPosition | null>(null)
  const [dragging, setDragging] = useState(false)
  const [editingZoom, setEditingZoom] = useState(false)
  const [zoomDraft, setZoomDraft] = useState('')

  useEffect(() => {
    if (!editingZoom && restoreZoomFocusRef.current) {
      restoreZoomFocusRef.current = false
      zoomButtonRef.current?.focus()
    }
  }, [editingZoom])

  const startZoomEdit = (): void => {
    if (disabled) return
    setZoomDraft(String(percentage))
    setEditingZoom(true)
  }

  const commitZoomEdit = (): void => {
    restoreZoomFocusRef.current = true
    setEditingZoom(false)
    const parsed = Number(zoomDraft.trim().replace(/%$/, ''))
    if (Number.isFinite(parsed) && parsed > 0) {
      onZoomTo(Math.max(1, Math.round(parsed)))
    }
  }

  const cancelZoomEdit = (): void => {
    restoreZoomFocusRef.current = true
    setEditingZoom(false)
  }

  const handleZoomInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.blur()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      cancelZoomEdit()
    }
  }

  const saveLabel = saving
    ? t(($) => $.imageViewer.saving)
    : canSave
      ? t(($) => $.imageViewer.saveAs)
      : (saveDisabledReason ?? t(($) => $.imageViewer.saveAs))
  const saveAriaLabel = saving ? t(($) => $.imageViewer.saving) : t(($) => $.imageViewer.saveAs)

  const textButtonClass = (active: boolean): string =>
    cn(
      'flex h-7 items-center rounded-md px-2.5 text-xs font-medium transition-colors duration-150',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
      active ? 'bg-accent-light text-accent' : 'text-text-muted hover:bg-hover hover:text-text',
      'disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-text-muted',
    )

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const target = event.target
    if (
      target instanceof Element &&
      target.closest('button, a, input, select, textarea, [role="button"]')
    ) {
      return
    }
    const dock = dockRef.current
    const parent = dock?.parentElement
    if (!dock || !parent) return
    const dockRect = dock.getBoundingClientRect()
    const parentRect = parent.getBoundingClientRect()
    if (parentRect.width <= 0 || parentRect.height <= 0) return
    const originLeft = dockRect.left - parentRect.left
    const originTop = dockRect.top - parentRect.top
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft,
      originTop,
    }
    setPosition({ left: originLeft, top: originTop })
    setDragging(true)
    event.preventDefault()
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // 测试环境或已释放的指针不支持捕获，拖动仍可通过冒泡事件继续。
      }
    }
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (drag?.pointerId !== event.pointerId) return
    const dock = dockRef.current
    const parent = dock?.parentElement
    if (!dock || !parent) return
    const dockRect = dock.getBoundingClientRect()
    const parentRect = parent.getBoundingClientRect()
    const maxLeft = Math.max(0, parentRect.width - dockRect.width)
    const maxTop = Math.max(0, parentRect.height - dockRect.height)
    setPosition({
      left: Math.min(maxLeft, Math.max(0, drag.originLeft + event.clientX - drag.startX)),
      top: Math.min(maxTop, Math.max(0, drag.originTop + event.clientY - drag.startY)),
    })
  }

  const endDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (drag?.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    if (typeof event.currentTarget.releasePointerCapture === 'function') {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // 指针未处于捕获状态时忽略。
      }
    }
  }

  return (
    <div
      ref={dockRef}
      data-testid="image-viewer-dock"
      className={cn(
        'absolute z-10 flex w-max max-w-[calc(100%-1rem)] touch-none items-center overflow-x-auto rounded-xl border border-glass-border',
        'bg-glass-bg/95 px-2 py-1.5 shadow-dialog backdrop-blur-md scrollbar-none [&::-webkit-scrollbar]:hidden',
        position ? '' : 'bottom-4 left-1/2 -translate-x-1/2',
        dragging && 'select-none',
      )}
      style={position ? { left: position.left, top: position.top } : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <span
        data-testid="image-viewer-dock-handle"
        title={t(($) => $.imageViewer.dragDock)}
        aria-hidden="true"
        className={cn(
          'mr-1 flex h-7 w-4 shrink-0 items-center justify-center text-text-muted/70',
          dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        <GripHorizontal className="size-4" />
      </span>

      <div className="flex flex-nowrap items-center justify-center gap-x-0.5">
        {canToggleFilmstrip && (
          <>
            <IconButton
              size="md"
              label={
                filmstripOpen
                  ? t(($) => $.imageViewer.hideFilmstrip)
                  : t(($) => $.imageViewer.showFilmstrip)
              }
              isActive={filmstripOpen}
              onClick={onToggleFilmstrip}
            >
              <Film className="size-4" aria-hidden="true" />
            </IconButton>
            <span className={DIVIDER_CLASS} aria-hidden="true" />
          </>
        )}

        <IconButton
          size="md"
          label={t(($) => $.imageViewer.zoomOut)}
          onClick={onZoomOut}
          disabled={disabled || !canZoomOut}
        >
          <Minus className="size-4" aria-hidden="true" />
        </IconButton>
        {editingZoom ? (
          <input
            data-testid="zoom-input"
            type="text"
            inputMode="numeric"
            aria-label={t(($) => $.imageViewer.zoomPercentLabel)}
            value={zoomDraft}
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setZoomDraft(event.currentTarget.value)}
            onBlur={commitZoomEdit}
            onKeyDown={handleZoomInputKeyDown}
            className="h-7 w-14 rounded-md border border-accent bg-surface px-1 text-center text-xs font-medium tabular-nums text-text outline-none"
          />
        ) : (
          <button
            ref={zoomButtonRef}
            type="button"
            data-testid="zoom-percentage"
            aria-label={t(($) => $.imageViewer.editZoom)}
            title={t(($) => $.imageViewer.editZoom)}
            disabled={disabled}
            onClick={startZoomEdit}
            className="flex h-7 min-w-11 items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums text-text transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
          >
            {percentage}%
          </button>
        )}
        <IconButton
          size="md"
          label={t(($) => $.imageViewer.zoomIn)}
          onClick={onZoomIn}
          disabled={disabled || !canZoomIn}
        >
          <Plus className="size-4" aria-hidden="true" />
        </IconButton>

        <span className={DIVIDER_CLASS} aria-hidden="true" />

        <button
          type="button"
          onClick={onFit}
          disabled={disabled}
          aria-pressed={isFit}
          className={textButtonClass(isFit)}
        >
          {t(($) => $.imageViewer.fitToWindow)}
        </button>
        <button
          type="button"
          onClick={onActual}
          disabled={disabled}
          aria-pressed={isActual}
          className={textButtonClass(isActual)}
        >
          {t(($) => $.imageViewer.actualSize)}
        </button>

        <span className={DIVIDER_CLASS} aria-hidden="true" />

        <IconButton
          size="md"
          label={t(($) => $.imageViewer.rotateLeft)}
          onClick={onRotateLeft}
          disabled={disabled}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton
          size="md"
          label={t(($) => $.imageViewer.rotateRight)}
          onClick={onRotateRight}
          disabled={disabled}
        >
          <RotateCw className="size-4" aria-hidden="true" />
        </IconButton>

        <span className={DIVIDER_CLASS} aria-hidden="true" />

        <IconButton
          size="md"
          label={saveLabel}
          ariaLabel={saveAriaLabel}
          onClick={onSave}
          disabled={!canSave || saving}
        >
          {saving ? (
            <LoaderIcon className="size-4" />
          ) : (
            <Download className="size-4" aria-hidden="true" />
          )}
        </IconButton>
        {onDelete && (
          <IconButton
            size="md"
            variant="danger"
            label={t(($) => $.common.action.delete)}
            onClick={onDelete}
            disabled={deleting}
          >
            {deleting ? (
              <LoaderIcon className="size-4" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
          </IconButton>
        )}
      </div>
    </div>
  )
}
