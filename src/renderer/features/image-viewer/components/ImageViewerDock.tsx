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
      'flex h-7 items-center rounded-md px-2.5 text-xs font-medium transition-colors duration-150',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
      active ? 'bg-accent-light text-accent' : 'text-text-muted hover:bg-hover hover:text-text',
      'disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-text-muted',
    )

  return (
    <div
      data-testid="image-viewer-dock"
      className="flex flex-wrap items-center justify-center gap-x-0.5 gap-y-0.5"
    >
      <IconButton
        size="md"
        label={t(($) => $.imageViewer.zoomOut)}
        onClick={onZoomOut}
        disabled={disabled || !canZoomOut}
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </IconButton>
      <span
        data-testid="zoom-percentage"
        className="w-11 select-none text-center text-xs font-medium tabular-nums text-text"
      >
        {percentage}%
      </span>
      <IconButton
        size="md"
        label={t(($) => $.imageViewer.zoomIn)}
        onClick={onZoomIn}
        disabled={disabled || !canZoomIn}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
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
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        size="md"
        label={t(($) => $.imageViewer.rotateRight)}
        onClick={onRotateRight}
        disabled={disabled}
      >
        <RotateCw className="h-4 w-4" aria-hidden="true" />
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
          <LoaderIcon className="h-4 w-4" />
        ) : (
          <Download className="h-4 w-4" aria-hidden="true" />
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
            <LoaderIcon className="h-4 w-4" />
          ) : (
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          )}
        </IconButton>
      )}
    </div>
  )
}
