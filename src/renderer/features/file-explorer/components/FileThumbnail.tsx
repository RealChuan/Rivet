import type { FileInfo } from '@shared/types/index.js'
import { isViewableImageFile } from '@shared/utils/index.js'
import type { ThumbnailService } from '../../../utils/thumbnail-service.js'
import { FileIcon } from '../../../components/common/index.js'
import { useThumbnail } from '../../../hooks/index.js'
import { cn } from '../../../utils/index.js'

interface FileThumbnailProps {
  sessionId: string
  file: FileInfo
  thumbnailService: ThumbnailService
  /** 缩略图就绪时应用的尺寸类名 */
  thumbnailClassName: string
  /** 默认图标（非图片、加载中或失败）的类名 */
  iconClassName: string
}

const DefaultIcon = ({ file, className }: { file: FileInfo; className: string }) => (
  <FileIcon type={file.type} name={file.name} className={className} />
)

const ImageThumbnail = ({
  sessionId,
  file,
  thumbnailService,
  thumbnailClassName,
  iconClassName,
}: FileThumbnailProps) => {
  const thumbnail = useThumbnail(thumbnailService, sessionId, file, false)

  if (thumbnail.status !== 'ready') {
    return <DefaultIcon file={file} className={iconClassName} />
  }

  return (
    <img
      src={thumbnail.dataUrl}
      alt=""
      draggable={false}
      className={cn('select-none object-cover', thumbnailClassName)}
    />
  )
}

/** 详细信息/图标布局中的缩略图：仅可解码的图片触发加载，加载中与失败均回退到默认图标。 */
export const FileThumbnail = ({
  sessionId,
  file,
  thumbnailService,
  thumbnailClassName,
  iconClassName,
}: FileThumbnailProps) => {
  if (!isViewableImageFile(file)) {
    return <DefaultIcon file={file} className={iconClassName} />
  }

  return (
    <ImageThumbnail
      sessionId={sessionId}
      file={file}
      thumbnailService={thumbnailService}
      thumbnailClassName={thumbnailClassName}
      iconClassName={iconClassName}
    />
  )
}
