import { AlertCircle, RotateCcw, Folder } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const SKELETON_WIDTHS = [92, 88, 95, 85, 90, 87, 93, 86]

export const FileViewLoading = () => {
  return (
    <div className="h-full p-4 space-y-2">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={`skeleton-${i}`}
          className="h-8 rounded-md animate-skeleton-shimmer"
          style={{
            width: `${SKELETON_WIDTHS[i]}%`,
            background: `linear-gradient(90deg, var(--color-hover) 25%, var(--color-subtle-hover) 37%, var(--color-hover) 63%)`,
            backgroundSize: '200% 100%',
          }}
        />
      ))}
    </div>
  )
}

interface FileViewErrorProps {
  error: string
  onRetry: () => void
}
export const FileViewError = ({ error, onRetry }: FileViewErrorProps) => {
  const { t } = useTranslation()

  return (
    <div className="h-full flex flex-col items-center justify-center p-8 gap-4">
      <div className="size-10 rounded-lg bg-danger-light flex items-center justify-center">
        <AlertCircle className="size-5 stroke-danger stroke-2" />
      </div>
      <div className="text-center">
        <h3 className="text-sm font-medium text-text mb-1">{t(($) => $.fileExplorerList.error)}</h3>
        <p className="text-xs text-danger">{error}</p>
        <p className="mt-1 text-xs text-text-muted">{t(($) => $.fileExplorerList.errorHint)}</p>
      </div>
      <button
        onClick={onRetry}
        className="px-4 py-2 rounded-md bg-accent text-white text-xs font-medium border-none flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
      >
        <RotateCcw className="size-3.5 stroke-current stroke-2" />
        {t(($) => $.fileExplorerList.retry)}
      </button>
    </div>
  )
}

interface FileViewEmptyProps {
  /** 过滤后为空时文案要区分「空目录」和「没有匹配项」 */
  filtered?: boolean | undefined
  onClearFilter?: (() => void) | undefined
  onNewFolder?: (() => void) | undefined
}

export const FileViewEmpty = ({
  filtered = false,
  onClearFilter,
  onNewFolder,
}: FileViewEmptyProps) => {
  const { t } = useTranslation()

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3">
      <div className="size-12 rounded-xl bg-hover border border-border flex items-center justify-center">
        <Folder className="size-5 stroke-text-muted stroke-[1.5]" />
      </div>
      <p className="text-xs text-text-muted">
        {filtered ? t(($) => $.fileExplorerList.noMatches) : t(($) => $.fileExplorerList.empty)}
      </p>
      <div className="flex items-center gap-2">
        {filtered && onClearFilter && (
          <button
            type="button"
            data-testid="empty-clear-filter"
            onClick={onClearFilter}
            className="rounded-md border border-border bg-transparent px-3 py-1.5 text-xs text-text hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
          >
            {t(($) => $.fileExplorerList.clearFilter)}
          </button>
        )}
        {onNewFolder && (
          <button
            type="button"
            data-testid="empty-new-folder"
            onClick={onNewFolder}
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
          >
            {t(($) => $.file.action.newFolder)}
          </button>
        )}
      </div>
    </div>
  )
}
