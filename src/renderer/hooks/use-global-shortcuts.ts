import { useEffect } from 'react'
import { FILE_VIEW_MODE, PROTOCOL } from '@shared/constants/index.js'
import { useDirectoryInvalidation } from '../features/file-explorer/hooks/index.js'
import { useNavigationHistoryStore } from '../features/file-explorer/stores/navigation-history.js'
import { useConnectionStore } from '../features/session/stores/connection.js'
import { useSessionStore } from '../features/session/stores/session.js'
import { useTerminalStore } from '../features/terminal/stores/terminal.js'
import { useUiStore } from '../stores/ui.js'

export const useGlobalShortcuts = () => {
  const { invalidateSession, markSessionStale } = useDirectoryInvalidation()
  const activeSessionId = useSessionStore((state) => state.activeSessionId)
  const activeConnectionId = useSessionStore(
    (state) => state.sessions.find((s) => s.sessionId === state.activeSessionId)?.connectionId,
  )
  const activeCurrentPath = useSessionStore(
    (state) => state.sessions.find((s) => s.sessionId === state.activeSessionId)?.currentPath,
  )
  const updateCurrentPath = useSessionStore((state) => state.updateCurrentPath)
  const setFileViewMode = useUiStore((state) => state.setFileViewMode)
  const setAddressEditing = useUiStore((state) => state.setAddressEditing)
  const stepHistory = useNavigationHistoryStore((state) => state.step)
  const connections = useConnectionStore((state) => state.connections)
  const toggleTerminal = useTerminalStore((state) => state.toggle)
  const addTerminalTab = useTerminalStore((state) => state.addTab)
  const isSftpSession =
    connections.find((item) => item.id === activeConnectionId)?.protocol === PROTOCOL.SFTP

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      // 模态框打开时快捷键只属于对话框，不再作用于被遮罩的底层界面。
      if (document.querySelector('[role="dialog"]')) return

      // Ctrl+` 必须早于输入框守卫：xterm 的输入元件是 textarea。
      // 带上 Shift 是新建标签：Shift 会让 key 变成 `~`，两个都认。
      if ((e.ctrlKey || e.metaKey) && (e.key === '`' || e.key === '~')) {
        if (!isSftpSession) return
        e.preventDefault()
        if (!e.shiftKey) {
          toggleTerminal()
          return
        }
        if (activeSessionId && activeCurrentPath !== undefined) {
          addTerminalTab(activeSessionId, activeCurrentPath)
        }
        return
      }

      const target = e.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return

      // Alt+←/→ 与资源管理器一致；只对当前会话生效，隐藏会话不响应。
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (!activeSessionId || !activeConnectionId) return
        e.preventDefault()
        const path = stepHistory(activeConnectionId, e.key === 'ArrowLeft' ? -1 : 1)
        if (path === null) return
        updateCurrentPath(activeSessionId, path)
        void markSessionStale(activeSessionId)
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        if (!activeSessionId) return
        e.preventDefault()
        setAddressEditing(activeSessionId)
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault()
        if (activeSessionId) setFileViewMode(activeSessionId, FILE_VIEW_MODE.LIST)
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.key === '2') {
        e.preventDefault()
        if (activeSessionId) setFileViewMode(activeSessionId, FILE_VIEW_MODE.GRID)
        return
      }

      if (e.key === 'F5') {
        e.preventDefault()
        if (activeSessionId) {
          void invalidateSession(activeSessionId)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    activeConnectionId,
    activeCurrentPath,
    activeSessionId,
    addTerminalTab,
    invalidateSession,
    isSftpSession,
    markSessionStale,
    setAddressEditing,
    setFileViewMode,
    stepHistory,
    toggleTerminal,
    updateCurrentPath,
  ])
}
