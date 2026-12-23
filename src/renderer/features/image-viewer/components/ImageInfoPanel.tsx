import { ChevronDown, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { formatDate, formatFileSize, imageFormatLabelOf } from '@shared/utils/index.js'
import type { ImageDecoderInfo } from '../utils/decoder-info.js'
import { formatAspectRatio, formatMegapixels } from '../utils/image-info.js'

interface ImageInfoPanelProps {
  file: FileInfo
  dimensions: { width: number; height: number } | null
  decoderInfo: ImageDecoderInfo | null
}

interface InfoRowProps {
  label: string
  value: string
  title?: string
}

const InfoRow = ({ label, value, title }: InfoRowProps) => (
  <div className="flex items-baseline justify-between gap-2.5">
    <dt className="shrink-0 text-text-muted">{label}</dt>
    <dd
      className="min-w-0 truncate text-right font-medium tabular-nums text-text"
      title={title ?? value}
    >
      {value}
    </dd>
  </div>
)

export const ImageInfoPanel = ({ file, dimensions, decoderInfo }: ImageInfoPanelProps) => {
  const { t, i18n } = useTranslation()
  const [expanded, setExpanded] = useState(true)
  const placeholder = '—'

  const format = imageFormatLabelOf(file.name)
  const aspectRatio = dimensions
    ? formatAspectRatio(dimensions.width, dimensions.height)
    : undefined
  const megapixels = dimensions ? formatMegapixels(dimensions.width, dimensions.height) : undefined
  const animation = decoderInfo
    ? decoderInfo.animated
      ? t(($) => $.imageViewer.info.frames, { count: decoderInfo.frameCount })
      : t(($) => $.imageViewer.info.static)
    : undefined
  const colorSpace = decoderInfo?.colorSpace
  const modified = formatDate(file.modifyTime, i18n.language)

  return (
    <section aria-label={t(($) => $.imageViewer.info.title)} className="shrink-0 px-4 pb-3 pt-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-text-muted">
          {t(($) => $.imageViewer.info.title)}
        </h3>
        <button
          type="button"
          onClick={() => setExpanded((previous) => !previous)}
          aria-expanded={expanded}
          aria-label={t(($) => $.imageViewer.info.toggle)}
          title={t(($) => $.imageViewer.info.toggle)}
          className="flex h-6 w-6 items-center justify-center rounded-md text-text-muted transition-colors duration-150 hover:bg-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-2.5 flex flex-col gap-3">
          <dl className="flex flex-col gap-1.5 text-xs leading-5">
            <InfoRow label={t(($) => $.imageViewer.info.format)} value={format ?? placeholder} />
            <InfoRow
              label={t(($) => $.imageViewer.info.dimensions)}
              value={dimensions ? `${dimensions.width} × ${dimensions.height}` : placeholder}
            />
            <InfoRow
              label={t(($) => $.imageViewer.info.aspectRatio)}
              value={aspectRatio ?? placeholder}
            />
            <InfoRow
              label={t(($) => $.imageViewer.info.megapixels)}
              value={megapixels ?? placeholder}
            />
            {animation && (
              <InfoRow label={t(($) => $.imageViewer.info.animation)} value={animation} />
            )}
            {colorSpace && (
              <InfoRow label={t(($) => $.imageViewer.info.colorSpace)} value={colorSpace} />
            )}
          </dl>

          <dl className="flex flex-col gap-1.5 border-t border-border pt-2.5 text-xs leading-5">
            <InfoRow
              label={t(($) => $.imageViewer.info.fileSize)}
              value={formatFileSize(file.size, i18n.language)}
            />
            <InfoRow
              label={t(($) => $.imageViewer.info.modified)}
              value={modified}
              title={modified}
            />
          </dl>
        </div>
      )}
    </section>
  )
}
