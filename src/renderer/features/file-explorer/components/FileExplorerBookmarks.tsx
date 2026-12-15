import { Bookmark, Star, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../../../components/ui/index.js'
import { useClickOutside } from '../../../hooks/index.js'
import { useConnectionBookmarks, useNavigateToDirectory } from '../hooks/index.js'

interface FileExplorerBookmarksProps {
  sessionId: string
}

/** 书签入口：只负责列出与跳转；添加/移除书签在右键菜单里完成。 */
export const FileExplorerBookmarks = ({ sessionId }: FileExplorerBookmarksProps) => {
  const { t } = useTranslation()
  const { paths, toggleBookmark } = useConnectionBookmarks(sessionId)
  const { navigate } = useNavigateToDirectory(sessionId)

  const [open, setOpen] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)

  useClickOutside({
    ref: popoverRef,
    enabled: open,
    event: 'click',
    onOutside: () => setOpen(false),
  })

  return (
    <div ref={popoverRef} className="relative shrink-0">
      <button
        onClick={() => setOpen((prev) => !prev)}
        title={t(($) => $.bookmarks.title)}
        aria-label={t(($) => $.bookmarks.title)}
        aria-expanded={open}
        data-testid="bookmark-menu"
        className="shrink-0 w-6 h-6 rounded-md flex items-center justify-center border-none bg-transparent text-text-muted hover:text-text hover:bg-hover transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
      >
        <Bookmark className="w-3.5 h-3.5 stroke-current stroke-2" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 bg-glass-bg rounded-lg shadow-dropdown border border-glass-border p-1.5 min-w-72 z-1000 animate-menu-in">
          {paths.length === 0 ? (
            <div className="px-2.5 py-2">
              <div className="text-sm text-text">{t(($) => $.bookmarks.empty)}</div>
              <div className="mt-1 text-xs text-text-muted flex items-start gap-1.5">
                <Star className="w-3.5 h-3.5 stroke-current stroke-2 shrink-0 mt-0.5" />
                {t(($) => $.bookmarks.hint)}
              </div>
            </div>
          ) : (
            paths.map((path) => (
              <div key={path} className="flex items-center gap-1">
                <button
                  onClick={() => {
                    void navigate(path).then((ok) => {
                      if (ok) setOpen(false)
                    })
                  }}
                  title={path}
                  data-testid="bookmark-item"
                  className="flex-1 min-w-0 px-2.5 py-2 text-left text-sm text-text bg-transparent border-none rounded-md hover:bg-hover transition-colors truncate focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
                >
                  {path}
                </button>
                <IconButton
                  size="sm"
                  variant="danger"
                  onClick={() => toggleBookmark(path)}
                  label={t(($) => $.bookmarks.remove)}
                >
                  <X className="w-3.5 h-3.5 stroke-current stroke-2" />
                </IconButton>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default FileExplorerBookmarks
