import { useCallback } from 'react'
import { ROOT_PATH } from '@shared/constants/index.js'
import { getParentPath } from '@shared/utils/index.js'
import { useSessionStore } from '../../session/stores/session.js'
import { useNavigationHistoryStore } from '../stores/navigation-history.js'
import { useDirectoryInvalidation } from './use-directory-invalidation.js'

/** 父目录路径；已在根目录时为 null。 */
export function parentDirectoryOf(currentPath: string): string | null {
  return currentPath === ROOT_PATH ? null : getParentPath(currentPath)
}

export interface DirectoryNavigationCommand {
  /** 切换当前目录并标脏该会话的目录缓存。 */
  navigate: (sessionId: string, path: string) => Promise<void>
  /** 跳到父目录；已在根目录时不动。 */
  goParent: (sessionId: string, currentPath: string) => Promise<void>
  /** 按连接的历史栈前进/后退；无路可走时不动。 */
  stepHistory: (sessionId: string, connectionId: string, delta: -1 | 1) => Promise<void>
}

/**
 * 目录跳转的唯一入口：更新会话 currentPath 与目录缓存失效始终成对发生，
 * 历史前进/后退也复用同一条路径。
 */
export function useDirectoryNavigationCommand(): DirectoryNavigationCommand {
  const updateCurrentPath = useSessionStore((state) => state.updateCurrentPath)
  const { markSessionStale } = useDirectoryInvalidation()
  const step = useNavigationHistoryStore((state) => state.step)

  const navigate = useCallback(
    async (sessionId: string, path: string) => {
      updateCurrentPath(sessionId, path)
      await markSessionStale(sessionId)
    },
    [markSessionStale, updateCurrentPath],
  )

  const goParent = useCallback(
    async (sessionId: string, currentPath: string) => {
      const parent = parentDirectoryOf(currentPath)
      if (parent === null) return
      await navigate(sessionId, parent)
    },
    [navigate],
  )

  const stepHistory = useCallback(
    async (sessionId: string, connectionId: string, delta: -1 | 1) => {
      const target = step(connectionId, delta)
      if (target === null) return
      await navigate(sessionId, target)
    },
    [navigate, step],
  )

  return { navigate, goParent, stepHistory }
}
