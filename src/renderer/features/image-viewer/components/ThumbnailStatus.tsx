import { ImageOff } from 'lucide-react'
import { LoaderIcon } from '../../../components/common/index.js'
import { cn } from '../../../utils/index.js'

interface ThumbnailStatusProps {
  status: 'loading' | 'failed'
  iconClassName?: string
}

/** 缩略图占位：加载中显示旋转指示，失败显示失效图片图标，避免两种状态看起来一样。 */
export const ThumbnailStatus = ({ status, iconClassName }: ThumbnailStatusProps) => {
  const iconClass = cn('shrink-0', iconClassName ?? 'size-4')
  return (
    <span
      data-testid={status === 'loading' ? 'thumbnail-loading' : 'thumbnail-failed'}
      aria-hidden="true"
      className="flex items-center justify-center text-text-muted"
    >
      {status === 'loading' ? (
        <LoaderIcon className={iconClass} />
      ) : (
        <ImageOff className={iconClass} />
      )}
    </span>
  )
}
