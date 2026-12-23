import { Download, Minus, Plus, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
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
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  onActual: () => void
  onRotateLeft: () => void
  onRotateRight: () => void
  onSave: () => void
  onDelete?: (() => void) | undefined
  deleting: boolean
}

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
  onZoomIn,
  onZoomOut,
  onFit,
  onActual,
  onRotateLeft,
  onRotateRight,
  onSave,
  onDelete,
  deleting,
}: ImageViewerDockProps) => {
  const { t } = useTranslation()
  const saveLabel = saving
    ? t(($) => $.imageViewer.saving)
    : canSave
      ? t(($) => $.imageViewer.saveAs)
      : (saveDisabledReason ?? t(($) => $.imageViewer.saveAs))
  const saveAriaLabel = saving ? t(($) => $.imageViewer.saving) : t(($) => $.imageViewer.saveAs)

  const textButtonClass = (active: boolean): string =>
    cn(
      'flex h-8 items-center rounded-lg px-2.5 text-xs font-medium transition-colors duration-150',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
      active ? 'bg-accent-light text-accent' : 'text-text-muted hover:bg-hover hover:text-text',
      'disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-text-muted',
    )

  return (
    <div
      data-testid="image-viewer-dock"
      className={cn(
        'pointer-events-auto flex items-center gap-1 rounded-xl border border-glass-border',
        'bg-surface px-2 py-1.5 shadow-dropdown backdrop-blur-xl',
      )}
    >
      <IconButton
        size="lg"
        label={t(($) => $.imageViewer.zoomOut)}
        onClick={onZoomOut}
        disabled={disabled || !canZoomOut}
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </IconButton>
      <span
        data-testid="zoom-percentage"
        className="w-14 select-none text-center text-xs tabular-nums text-text"
      >
        {percentage}%
      </span>
      <IconButton
        size="lg"
        label={t(($) => $.imageViewer.zoomIn)}
        onClick={onZoomIn}
        disabled={disabled || !canZoomIn}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </IconButton>

      <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />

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

      <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />

      <IconButton
        size="lg"
        label={t(($) => $.imageViewer.rotateLeft)}
        onClick={onRotateLeft}
        disabled={disabled}
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        size="lg"
        label={t(($) => $.imageViewer.rotateRight)}
        onClick={onRotateRight}
        disabled={disabled}
      >
        <RotateCw className="h-4 w-4" aria-hidden="true" />
      </IconButton>

      <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />

      <IconButton
        size="lg"
        label={saveLabel}
        ariaLabel={saveAriaLabel}
        onClick={onSave}
        disabled={!canSave || saving}
      >
        {saving ? (
          <LoaderIcon className="h-4 w-4" />
        ) : (
          <Download className="h-4 w-4" aria-hidden="true" />
        )}
      </IconButton>
      {onDelete && (
        <IconButton
          size="lg"
          variant="danger"
          label={t(($) => $.common.action.delete)}
          onClick={onDelete}
          disabled={deleting}
        >
          {deleting ? (
            <LoaderIcon className="h-4 w-4" />
          ) : (
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          )}
        </IconButton>
      )}
    </div>
  )
}
