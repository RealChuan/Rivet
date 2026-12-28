import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import {
  formatDate,
  formatFileSize,
  formatPermissions,
  imageFormatLabelOf,
  imageMimeTypeOf,
} from '@shared/utils/index.js'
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
    <dd className="min-w-0 truncate text-right tabular-nums text-text" title={title ?? value}>
      {value}
    </dd>
  </div>
)

export const ImageInfoPanel = ({ file, dimensions, decoderInfo }: ImageInfoPanelProps) => {
  const { t, i18n } = useTranslation()
  const placeholder = '—'

  const format = imageFormatLabelOf(file.name)
  const mimeType = imageMimeTypeOf(file.name)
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
  const fileSize = formatFileSize(file.size, i18n.language)
  const exactSize = `${file.size.toLocaleString(i18n.language)} B`
  const permissions =
    file.permissions ?? (file.mode === undefined ? undefined : formatPermissions(file.mode))
  const hasFileExtras = file.owner !== undefined || permissions !== undefined

  return (
    <section
      aria-label={t(($) => $.imageViewer.info.title)}
      className="flex flex-col gap-2.5 px-4 py-3"
    >
      <h3 className="text-xs font-medium text-text-muted">{t(($) => $.imageViewer.info.title)}</h3>

      <dl className="flex flex-col gap-1.5 text-xs/5">
        <InfoRow label={t(($) => $.imageViewer.info.format)} value={format ?? placeholder} />
        {mimeType && <InfoRow label={t(($) => $.imageViewer.info.mimeType)} value={mimeType} />}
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
        {animation && <InfoRow label={t(($) => $.imageViewer.info.animation)} value={animation} />}
        {colorSpace && (
          <InfoRow label={t(($) => $.imageViewer.info.colorSpace)} value={colorSpace} />
        )}
      </dl>

      <dl className="flex flex-col gap-1.5 border-t border-border pt-2.5 text-xs/5">
        <InfoRow label={t(($) => $.imageViewer.info.fileSize)} value={fileSize} title={exactSize} />
        <InfoRow label={t(($) => $.imageViewer.info.modified)} value={modified} title={modified} />
        {hasFileExtras && (
          <>
            {file.owner !== undefined && (
              <InfoRow label={t(($) => $.imageViewer.info.owner)} value={file.owner} />
            )}
            {permissions !== undefined && (
              <InfoRow label={t(($) => $.imageViewer.info.permissions)} value={permissions} />
            )}
          </>
        )}
        <div className="flex flex-col gap-0.5">
          <dt className="text-text-muted">{t(($) => $.imageViewer.info.path)}</dt>
          <dd title={file.absolutePath} className="select-text break-all text-2xs/4 text-text">
            {file.absolutePath}
          </dd>
        </div>
      </dl>
    </section>
  )
}
