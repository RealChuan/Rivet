import { useCallback, useMemo } from 'react'
import { useSessionStore } from '../../session/stores/session.js'
import { useBookmarkStore } from '../stores/bookmarks.js'

/** 稳定空数组：selector 每次返回新数组会触发 useSyncExternalStore 反复重渲染。 */
const NO_PATHS: readonly string[] = []

export interface ConnectionBookmarks {
  paths: readonly string[]
  bookmarkedPaths: ReadonlySet<string>
  toggleBookmark: (path: string) => void
}

/** 当前连接下的书签；书签按 `connectionId` 归属，重连后仍然有效。 */
export function useConnectionBookmarks(sessionId: string): ConnectionBookmarks {
  const connectionId =
    useSessionStore(
      (state) => state.sessions.find((s) => s.sessionId === sessionId)?.connectionId,
    ) ?? ''
  const paths = useBookmarkStore((state) => state.bookmarks[connectionId] ?? NO_PATHS)
  const toggle = useBookmarkStore((state) => state.toggle)
  const bookmarkedPaths = useMemo(() => new Set(paths), [paths])

  const toggleBookmark = useCallback(
    (path: string) => {
      if (connectionId === '') return
      toggle(connectionId, path)
    },
    [connectionId, toggle],
  )

  return { paths, bookmarkedPaths, toggleBookmark }
}
