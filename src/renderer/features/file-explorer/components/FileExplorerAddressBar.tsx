import { useQueryClient } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { normalizePath } from '@shared/utils/index.js'
import { queryKeys } from '../../../api/query-client.js'
import { formatCommandShortcut } from '../../../commands/shortcuts.js'
import { Tooltip } from '../../../components/ui/index.js'
import { useUiStore } from '../../../stores/index.js'
import { cn } from '../../../utils/index.js'
import {
  useConnectionBookmarks,
  useDirectoryNavigationCommand,
  useNavigateToDirectory,
} from '../hooks/index.js'
import { useNavigationHistoryStore } from '../stores/navigation-history.js'
import { buildPathSuggestions } from '../utils/path-suggestions.js'
import FileExplorerBookmarks from './FileExplorerBookmarks.js'
import FileExplorerBreadcrumb from './FileExplorerBreadcrumb.js'

interface FileExplorerAddressBarProps {
  sessionId: string
  connectionId: string
  currentPath: string
}

/** 绝对路径校验：只允许当前连接内的绝对路径，拒绝遍历段。 */
function validatePath(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const normalized = normalizePath(trimmed)
  if (!normalized.startsWith('/')) return null
  if (normalized.split('/').includes('..')) return null
  return normalized
}

/**
 * 路径栏：面包屑/输入框与该行的操作（编辑路径、书签）共用同一个容器，
 * 边框与底色跟着编辑态切换，避免路径和右侧按钮看起来像两套控件。
 * 编辑态提供最近访问与基于本地已知路径的补全建议（不新增远端请求）。
 */
export const FileExplorerAddressBar = ({
  sessionId,
  connectionId,
  currentPath,
}: FileExplorerAddressBarProps) => {
  const { t } = useTranslation()
  const editing = useUiStore((state) => state.addressEditingSessionId === sessionId)
  const setAddressEditing = useUiStore((state) => state.setAddressEditing)
  const { navigate: navigateToPath } = useDirectoryNavigationCommand()
  const { navigate } = useNavigateToDirectory(sessionId)
  const { paths: bookmarkPaths } = useConnectionBookmarks(sessionId)
  const history = useNavigationHistoryStore((state) => state.histories[connectionId])
  const queryClient = useQueryClient()
  const listboxId = useId()

  // null 表示还没改过：显示当前路径，避免用 effect 把 currentPath 同步进 state。
  const [draft, setDraft] = useState<string | null>(null)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [isChecking, setIsChecking] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  const recentPaths = history ? history.paths.slice(0, history.index + 1).reverse() : []
  const cachedDirectories = queryClient
    .getQueriesData<FileInfo[]>({ queryKey: queryKeys.session(sessionId) })
    .flatMap(([key, files]) => {
      const directory = key[2]
      return typeof directory === 'string' && Array.isArray(files)
        ? [{ path: directory, files }]
        : []
    })
  const suggestions = editing
    ? buildPathSuggestions({
        value: draft,
        currentPath,
        recentPaths,
        bookmarkPaths,
        cachedDirectories,
      })
    : []
  const showSuggestions = editing && errorText === null && suggestions.length > 0

  /** 面包屑的每一段都是当前目录的祖先，必然存在，不需要再 stat。 */
  const goToKnownPath = (path: string) => {
    void navigateToPath(sessionId, path)
  }

  const close = () => {
    setDraft(null)
    setErrorText(null)
    setActiveIndex(-1)
    setAddressEditing(null)
  }

  const goToPath = async (target: string) => {
    if (isChecking) return
    if (target === normalizePath(currentPath)) {
      close()
      return
    }
    setIsChecking(true)
    try {
      if (await navigate(target)) close()
    } finally {
      setIsChecking(false)
    }
  }

  const submit = async () => {
    const target = validatePath(draft ?? currentPath)
    if (target === null) {
      setErrorText(t(($) => $.fileExplorerList.invalidAddress))
      return
    }
    setErrorText(null)
    await goToPath(target)
  }

  return (
    <div
      className={cn(
        'relative flex items-center gap-0.5 flex-1 min-w-0 h-8 pl-1 pr-0.5 rounded-md transition-shadow',
        editing ? 'bg-surface ring-2 ring-ring' : 'bg-bg-secondary',
      )}
    >
      {editing ? (
        <>
          <form
            className="flex-1 min-w-0 h-full"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <input
              ref={inputRef}
              value={draft ?? currentPath}
              onChange={(e) => {
                setDraft(e.target.value)
                setErrorText(null)
                setActiveIndex(-1)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  close()
                  return
                }
                if (e.key === 'ArrowDown' && suggestions.length > 0) {
                  e.preventDefault()
                  setActiveIndex((previous) =>
                    previous >= suggestions.length - 1 ? 0 : previous + 1,
                  )
                  return
                }
                if (e.key === 'ArrowUp' && suggestions.length > 0) {
                  e.preventDefault()
                  setActiveIndex((previous) =>
                    previous <= 0 ? suggestions.length - 1 : previous - 1,
                  )
                  return
                }
                if (e.key === 'Enter') {
                  const chosen = activeIndex >= 0 ? suggestions[activeIndex] : undefined
                  if (chosen !== undefined) {
                    e.preventDefault()
                    void goToPath(chosen.path)
                  }
                }
              }}
              onBlur={close}
              role="combobox"
              aria-expanded={showSuggestions}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={
                showSuggestions && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
              }
              aria-busy={isChecking}
              aria-label={t(($) => $.fileExplorerList.editAddress)}
              data-testid="address-input"
              spellCheck={false}
              className="size-full px-1.5 rounded-md border-none bg-transparent text-xs font-mono text-text focus:shadow-none"
            />
          </form>
          {errorText !== null && (
            <div
              role="alert"
              data-testid="address-error"
              className="absolute inset-x-0 top-full z-1000 mt-1 rounded-lg border border-danger-border bg-glass-bg px-2.5 py-2 text-xs text-danger shadow-dropdown"
            >
              {errorText}
            </div>
          )}
          {showSuggestions && (
            <div
              id={listboxId}
              role="listbox"
              aria-label={t(($) => $.fileExplorerList.editAddress)}
              className="absolute inset-x-0 top-full z-1000 mt-1 max-h-72 overflow-y-auto rounded-lg border border-glass-border bg-glass-bg p-1 shadow-dropdown animate-menu-in"
            >
              <div className="px-2.5 py-1 text-2xs font-medium text-text-muted">
                {draft === null || draft.trim() === ''
                  ? t(($) => $.fileExplorerList.recentPaths)
                  : t(($) => $.fileExplorerList.pathSuggestions)}
              </div>
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion.path}
                  id={`${listboxId}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  tabIndex={-1}
                  data-testid="address-suggestion"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => void goToPath(suggestion.path)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md border-none bg-transparent px-2.5 py-1.5 text-left transition-colors',
                    index === activeIndex ? 'bg-hover' : 'hover:bg-hover',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate text-xs text-text">
                    {suggestion.name}
                  </span>
                  <span className="max-w-1/2 shrink-0 truncate text-right text-2xs text-text-muted">
                    {suggestion.parent}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <FileExplorerBreadcrumb path={currentPath} onNavigate={goToKnownPath} />
          <Tooltip
            label={t(($) => $.fileExplorerList.editAddress)}
            shortcut={formatCommandShortcut('address.edit')}
          >
            <button
              type="button"
              onClick={() => setAddressEditing(sessionId)}
              aria-label={t(($) => $.fileExplorerList.editAddress)}
              data-testid="edit-address"
              className={`
                shrink-0 size-6 rounded-md flex items-center justify-center border-none bg-transparent
                text-text-muted hover:text-text hover:bg-hover transition-colors
                focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2
              `}
            >
              <Pencil className="size-3.5 stroke-current stroke-2" />
            </button>
          </Tooltip>
          <FileExplorerBookmarks sessionId={sessionId} currentPath={currentPath} />
        </>
      )}
    </div>
  )
}

export default FileExplorerAddressBar
