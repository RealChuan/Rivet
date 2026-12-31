import { useEffect } from 'react'
import { FILE_VIEW_LAYOUT, PROTOCOL } from '@shared/constants/index.js'
import { matchesCommand } from '../commands/shortcuts.js'
import { useDirectoryInvalidation } from '../features/file-explorer/hooks/use-directory-invalidation.js'
import { useDirectoryNavigationCommand } from '../features/file-explorer/hooks/use-directory-navigation-command.js'
import { useFileViewPreferencesStore } from '../features/file-explorer/stores/view-preferences.js'
import { useConnectionStore } from '../features/session/stores/connection.js'
import { useSessionStore } from '../features/session/stores/session.js'
import { useTerminalStore } from '../features/terminal/stores/terminal.js'
import { useUiStore } from '../stores/ui.js'

const isEditableTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLElement && target.isContentEditable)

export const useGlobalShortcuts = () => {
  const { invalidateSession } = useDirectoryInvalidation()
  const { goParent, stepHistory } = useDirectoryNavigationCommand()
  const activeSessionId = useSessionStore((state) => state.activeSessionId)
  const activeConnectionId = useSessionStore(
    (state) => state.sessions.find((s) => s.sessionId === state.activeSessionId)?.connectionId,
  )
  const activeCurrentPath = useSessionStore(
    (state) => state.sessions.find((s) => s.sessionId === state.activeSessionId)?.currentPath,
  )
  const updateViewPreferences = useFileViewPreferencesStore((state) => state.update)
  const setAddressEditing = useUiStore((state) => state.setAddressEditing)
  const toggleHiddenFiles = useUiStore((state) => state.toggleHiddenFiles)
  const toggleSidebar = useUiStore((state) => state.toggleSidebar)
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

      // 终端快捷键必须早于输入框守卫：xterm 的输入元件是 textarea。
      if (matchesCommand(e, 'terminal.toggle') || matchesCommand(e, 'terminal.newTab')) {
        if (!isSftpSession) return
        e.preventDefault()
        if (matchesCommand(e, 'terminal.newTab')) {
          if (activeSessionId && activeCurrentPath !== undefined) {
            addTerminalTab(activeSessionId, activeCurrentPath)
          }
          return
        }
        toggleTerminal()
        return
      }

      if (isEditableTarget(e.target)) return

      if (matchesCommand(e, 'navigate.back') || matchesCommand(e, 'navigate.forward')) {
        if (!activeSessionId || !activeConnectionId) return
        e.preventDefault()
        void stepHistory(
          activeSessionId,
          activeConnectionId,
          matchesCommand(e, 'navigate.back') ? -1 : 1,
        )
        return
      }

      if (matchesCommand(e, 'navigate.parent')) {
        if (!activeSessionId || activeCurrentPath === undefined) return
        e.preventDefault()
        void goParent(activeSessionId, activeCurrentPath)
        return
      }

      if (matchesCommand(e, 'address.edit')) {
        if (!activeSessionId) return
        e.preventDefault()
        setAddressEditing(activeSessionId)
        return
      }

      if (matchesCommand(e, 'hidden.toggle')) {
        if (!activeSessionId) return
        e.preventDefault()
        toggleHiddenFiles()
        return
      }

      if (matchesCommand(e, 'sidebar.toggle')) {
        e.preventDefault()
        toggleSidebar()
        return
      }

      if (matchesCommand(e, 'filter.focus')) {
        if (!activeSessionId) return
        const filterInput = document.querySelector<HTMLInputElement>('[data-testid="file-filter"]')
        if (!filterInput) return
        e.preventDefault()
        filterInput.focus()
        filterInput.select()
        return
      }

      if (matchesCommand(e, 'view.details')) {
        e.preventDefault()
        if (activeConnectionId) {
          updateViewPreferences(activeConnectionId, { layout: FILE_VIEW_LAYOUT.DETAILS })
        }
        return
      }

      if (matchesCommand(e, 'view.icons')) {
        e.preventDefault()
        if (activeConnectionId) {
          updateViewPreferences(activeConnectionId, { layout: FILE_VIEW_LAYOUT.ICONS })
        }
        return
      }

      if (matchesCommand(e, 'list.refresh')) {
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
    goParent,
    invalidateSession,
    isSftpSession,
    setAddressEditing,
    stepHistory,
    toggleHiddenFiles,
    toggleSidebar,
    toggleTerminal,
    updateViewPreferences,
  ])
}
