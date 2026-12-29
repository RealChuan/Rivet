import {
  Captions,
  Disc,
  ExternalLink,
  File,
  FileArchive,
  FileBox,
  FileCode,
  FileImage,
  FileMusic,
  FileSpreadsheet,
  FileText,
  FileType as FileTypeIcon,
  FileVideoCamera,
  Folder,
  Package,
  Presentation,
  type LucideIcon,
} from 'lucide-react'
import { FILE_KIND, type FileFormatKind, type FileType } from '@shared/constants/index.js'
import { fileKindOf } from '@shared/utils/index.js'
import { cn } from '../../utils/index.js'

interface FileIconProps {
  type: FileType
  /** 文件名，用于按文件分类挑选图标；不传时按未知文件处理 */
  name?: string
  className?: string
}

type IconSpec = {
  Icon: LucideIcon
  stroke: string
}

const ICON_SPEC: Record<FileFormatKind, IconSpec> = {
  archive: { Icon: FileArchive, stroke: 'var(--color-text-muted)' },
  audio: { Icon: FileMusic, stroke: 'var(--color-status-disconnected)' },
  code: { Icon: FileCode, stroke: 'var(--color-protocol-webdav)' },
  diskImage: { Icon: Disc, stroke: 'var(--color-text-muted)' },
  document: { Icon: FileText, stroke: 'var(--color-accent)' },
  executable: { Icon: FileBox, stroke: 'var(--color-text-muted)' },
  font: { Icon: FileTypeIcon, stroke: 'var(--color-text-muted)' },
  image: { Icon: FileImage, stroke: 'var(--color-status-connected)' },
  other: { Icon: File, stroke: 'var(--color-accent)' },
  package: { Icon: Package, stroke: 'var(--color-text-muted)' },
  pdf: { Icon: FileText, stroke: 'var(--color-danger)' },
  presentation: { Icon: Presentation, stroke: 'var(--color-warning)' },
  shortcut: { Icon: ExternalLink, stroke: 'var(--color-text-muted)' },
  spreadsheet: { Icon: FileSpreadsheet, stroke: 'var(--color-status-connected)' },
  subtitle: { Icon: Captions, stroke: 'var(--color-text-muted)' },
  video: { Icon: FileVideoCamera, stroke: 'var(--color-protocol-webdav)' },
}

export const FileIcon = ({ type, name = '', className = '' }: FileIconProps) => {
  const kind = fileKindOf({ type, name })
  if (kind === FILE_KIND.DIRECTORY) {
    return (
      <Folder
        className={cn('size-4', className)}
        fill="var(--color-warning)"
        stroke="none"
        aria-hidden="true"
      />
    )
  }

  const { Icon, stroke } = ICON_SPEC[kind]

  return (
    <Icon
      className={cn('size-4', className)}
      stroke={stroke}
      strokeWidth={1.5}
      aria-hidden="true"
    />
  )
}
