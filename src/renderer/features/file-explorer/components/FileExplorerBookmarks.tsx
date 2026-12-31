import { Bookmark, Star, X } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pathBasename } from '@shared/utils/index.js'
import { IconButton, Tooltip } from '../../../components/ui/index.js'
import { cn } from '../../../utils/index.js'
import { useConnectionBookmarks, useNavigateToDirectory } from '../hooks/index.js'

interface FileExplorerBookmarksProps {
  sessionId: string
  currentPath: string
}

function displayNameOf(path: string): string {
  if (path === '/') return '/'
  return pathBasename(path) || path
}

/** 书签入口：顶部可一键收藏/取消当前目录，下方列出并按名称+完整路径展示已有书签。 */
export const FileExplorerBookmarks = ({ sessionId, currentPath }: FileExplorerBookmarksProps) => {
  const { t } = useTranslation()
  const { paths, toggleBookmark } = useConnectionBookmarks(sessionId)
  const { navigate } = useNavigateToDirectory(sessionId)

  const [open, setOpen] = useState(false)
  const currentBookmarked = paths.includes(currentPath)

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <Tooltip label={t(($) => $.bookmarks.title)}>
        <PopoverPrimitive.Trigger asChild>
          <button
            aria-label={t(($) => $.bookmarks.title)}
            aria-expanded={open}
            data-testid="bookmark-menu"
            className="shrink-0 size-6 rounded-md flex items-center justify-center border-none bg-transparent text-text-muted hover:text-text hover:bg-hover transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
          >
            <Bookmark className="size-3.5 stroke-current stroke-2" />
          </button>
        </PopoverPrimitive.Trigger>
      </Tooltip>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={6}
          className="z-1000 min-w-72 max-w-96 rounded-lg border border-glass-border bg-glass-bg p-1.5 shadow-dropdown outline-none animate-menu-in"
        >
          <button
            type="button"
            data-testid="bookmark-current-toggle"
            onClick={() => toggleBookmark(currentPath)}
            aria-pressed={currentBookmarked}
            title={currentPath}
            className="mb-1 flex w-full items-center gap-2 rounded-md border-0 border-b border-solid border-border bg-transparent px-2.5 py-2 text-left text-xs text-text transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
          >
            <Star
              aria-hidden="true"
              className={cn(
                'size-3.5 shrink-0 stroke-current stroke-2',
                currentBookmarked && 'fill-current text-accent',
              )}
            />
            <span className="shrink-0">
              {currentBookmarked
                ? t(($) => $.bookmarks.removeCurrent)
                : t(($) => $.bookmarks.addCurrent)}
            </span>
            <span className="min-w-0 flex-1 truncate text-right text-2xs text-text-muted">
              {currentPath}
            </span>
          </button>

          {paths.length === 0 ? (
            <div className="px-2.5 py-2">
              <div className="text-sm text-text">{t(($) => $.bookmarks.empty)}</div>
              <div className="mt-1 text-xs text-text-muted flex items-start gap-1.5">
                <Star className="size-3.5 stroke-current stroke-2 shrink-0 mt-0.5" />
                {t(($) => $.bookmarks.hint)}
              </div>
            </div>
          ) : (
            paths.map((path) => {
              const isCurrent = path === currentPath
              return (
                <div
                  key={path}
                  className={cn('flex items-center gap-1 rounded-md', isCurrent && 'bg-selected')}
                >
                  <button
                    type="button"
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => {
                      void navigate(path).then((ok) => {
                        if (ok) setOpen(false)
                      })
                    }}
                    title={path}
                    data-testid="bookmark-item"
                    className="flex-1 min-w-0 px-2.5 py-2 text-left bg-transparent border-none rounded-md hover:bg-hover transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
                  >
                    <span
                      className={cn(
                        'block truncate text-sm font-medium',
                        isCurrent ? 'text-accent' : 'text-text',
                      )}
                    >
                      {displayNameOf(path)}
                    </span>
                    <span className="mt-0.5 block truncate text-2xs text-text-muted">{path}</span>
                  </button>
                  <IconButton
                    size="sm"
                    variant="danger"
                    onClick={() => toggleBookmark(path)}
                    label={t(($) => $.bookmarks.remove)}
                  >
                    <X className="size-3.5 stroke-current stroke-2" />
                  </IconButton>
                </div>
              )
            })
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

export default FileExplorerBookmarks
