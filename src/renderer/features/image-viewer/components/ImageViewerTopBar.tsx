import { Image as ImageIcon, Info, LayoutGrid, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { IconButton } from '../../../components/ui/index.js'

interface ImageViewerTopBarProps {
  viewMode: 'single' | 'gallery'
  activeFile: FileInfo
  current: number
  total: number
  infoOpen: boolean
  canSwitchView: boolean
  onToggleInfo: () => void
  onSelectView: (mode: 'single' | 'gallery') => void
  onClose: () => void
}

const pad = (value: number): string => String(value).padStart(2, '0')

export const ImageViewerTopBar = ({
  viewMode,
  activeFile,
  current,
  total,
  infoOpen,
  canSwitchView,
  onToggleInfo,
  onSelectView,
  onClose,
}: ImageViewerTopBarProps) => {
  const { t } = useTranslation()
  const galleryTitle = t(($) => $.imageViewer.listTitle)
  const title = viewMode === 'single' ? activeFile.name : galleryTitle

  return (
    <div
      data-testid="image-viewer-topbar"
      className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-glass-bg px-4"
    >
      <div className="flex min-w-0 flex-1 items-baseline gap-3">
        <Dialog.Title asChild>
          <h2
            data-testid="image-viewer-title"
            title={title}
            className="min-w-0 truncate text-sm/snug font-semibold tracking-[-0.01em] text-text"
          >
            {title}
          </h2>
        </Dialog.Title>
        {viewMode === 'single' ? (
          <span
            data-testid="image-position"
            aria-hidden="true"
            className="shrink-0 text-xs tabular-nums text-text-muted"
          >
            {pad(current)} / {pad(total)}
          </span>
        ) : (
          <span
            data-testid="image-gallery-count"
            aria-hidden="true"
            className="shrink-0 text-xs tabular-nums text-text-muted"
          >
            {total}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {viewMode === 'single' && (
          <IconButton
            size="md"
            label={t(($) => $.imageViewer.info.toggle)}
            isActive={infoOpen}
            onClick={onToggleInfo}
          >
            <Info className="size-4" aria-hidden="true" />
          </IconButton>
        )}
        {canSwitchView && (
          <>
            <IconButton
              size="md"
              label={t(($) => $.imageViewer.singleView)}
              isActive={viewMode === 'single'}
              onClick={() => onSelectView('single')}
            >
              <ImageIcon className="size-4" aria-hidden="true" />
            </IconButton>
            <IconButton
              size="md"
              label={t(($) => $.imageViewer.galleryView)}
              isActive={viewMode === 'gallery'}
              onClick={() => onSelectView('gallery')}
            >
              <LayoutGrid className="size-4" aria-hidden="true" />
            </IconButton>
          </>
        )}
        <IconButton variant="close" size="md" label={t(($) => $.common.close)} onClick={onClose}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  )
}
