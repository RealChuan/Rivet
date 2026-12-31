import { useCallback, useEffect } from 'react'
import { useNavigationHistoryStore } from '../stores/navigation-history.js'
import { useDirectoryNavigationCommand } from './use-directory-navigation-command.js'

export interface NavigationHistoryControls {
  canGoBack: boolean
  canGoForward: boolean
  goBack: () => void
  goForward: () => void
}

/**
 * 历史栈只存路径，不存目录内容：跳转后仍由 queryKey 重新列目录，
 * 新鲜度与正常进入目录一致。
 */
export function useNavigationHistory(
  sessionId: string,
  connectionId: string,
  currentPath: string,
): NavigationHistoryControls {
  const history = useNavigationHistoryStore((state) => state.histories[connectionId])
  const record = useNavigationHistoryStore((state) => state.record)
  const { stepHistory } = useDirectoryNavigationCommand()

  useEffect(() => {
    if (connectionId === '' || sessionId === '') return
    record(connectionId, currentPath)
  }, [connectionId, currentPath, record, sessionId])

  const go = useCallback(
    (delta: -1 | 1) => {
      if (connectionId === '' || sessionId === '') return
      void stepHistory(sessionId, connectionId, delta)
    },
    [connectionId, sessionId, stepHistory],
  )

  return {
    canGoBack: (history?.index ?? 0) > 0,
    canGoForward: history !== undefined && history.index < history.paths.length - 1,
    goBack: () => go(-1),
    goForward: () => go(1),
  }
}
