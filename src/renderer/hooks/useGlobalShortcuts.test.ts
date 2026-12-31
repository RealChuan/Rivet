import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FILE_VIEW_LAYOUT } from '@shared/constants/index.js'
import { useFileViewPreferencesStore } from '../features/file-explorer/stores/view-preferences.js'
import { useSessionStore } from '../features/session/stores/session.js'
import { useUiStore } from '../stores/ui.js'
import { useGlobalShortcuts } from './use-global-shortcuts.js'

const mockInvalidateSession = vi.fn().mockResolvedValue(undefined)
const mockMarkSessionStale = vi.fn().mockResolvedValue(undefined)
const mockUpdateCurrentPath = vi.fn()
const mockConfigSet = vi.fn()

vi.mock('../features/file-explorer/hooks/use-directory-invalidation.js', () => ({
  useDirectoryInvalidation: () => ({
    invalidateSession: mockInvalidateSession,
    invalidatePath: vi.fn(),
    markSessionStale: mockMarkSessionStale,
  }),
}))

vi.mock('../features/session/stores/session.js', () => ({
  useSessionStore: vi.fn(),
}))

describe('useGlobalShortcuts', () => {
  beforeEach(() => {
    mockInvalidateSession.mockClear()
    mockMarkSessionStale.mockClear()
    mockUpdateCurrentPath.mockClear()
    mockConfigSet.mockReset()
    mockConfigSet.mockResolvedValue({ success: true, value: undefined })
    useUiStore.setState({ showHiddenFiles: false, addressEditingSessionId: null })
    useFileViewPreferencesStore.setState({ preferences: {} })
    ;(window as unknown as Record<string, unknown>).electronAPI = {
      transfer: {},
      window: {},
      config: { set: mockConfigSet },
    }
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  function setupMocks(activeSessionId: string | null = 'session-1') {
    const mockState = {
      activeSessionId,
      sessions: activeSessionId
        ? [{ sessionId: activeSessionId, connectionId: 'conn-1', currentPath: '/a/b' }]
        : [],
      updateCurrentPath: mockUpdateCurrentPath,
    }
    ;(useSessionStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (selector: (state: typeof mockState) => unknown) => selector(mockState),
    )
  }

  it('should register a keydown event listener on mount', () => {
    setupMocks()
    const addSpy = vi.spyOn(window, 'addEventListener')

    renderHook(() => useGlobalShortcuts())

    expect(addSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
    addSpy.mockRestore()
  })

  it('should remove keydown event listener on unmount', () => {
    setupMocks()
    const removeSpy = vi.spyOn(window, 'removeEventListener')

    const { unmount } = renderHook(() => useGlobalShortcuts())
    unmount()

    expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
    removeSpy.mockRestore()
  })

  it('should invalidate the active session directory on F5', () => {
    setupMocks('session-1')

    renderHook(() => useGlobalShortcuts())

    const event = new KeyboardEvent('keydown', { key: 'F5' })
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault')
    window.dispatchEvent(event)

    expect(preventDefaultSpy).toHaveBeenCalled()
    expect(mockInvalidateSession).toHaveBeenCalledWith('session-1')
  })

  it('should not invalidate when activeSessionId is null', () => {
    setupMocks(null)

    renderHook(() => useGlobalShortcuts())

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F5' }))

    expect(mockInvalidateSession).not.toHaveBeenCalled()
  })

  it('should not invalidate on non-F5 keys', () => {
    setupMocks('session-1')

    renderHook(() => useGlobalShortcuts())

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))

    expect(mockInvalidateSession).not.toHaveBeenCalled()
  })

  it('toggles hidden files on Ctrl+H', () => {
    setupMocks('session-1')
    renderHook(() => useGlobalShortcuts())

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', ctrlKey: true }))
    expect(useUiStore.getState().showHiddenFiles).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', ctrlKey: true }))
    expect(useUiStore.getState().showHiddenFiles).toBe(false)
  })

  it('switches layout on Ctrl+1 / Ctrl+2 for the active connection', () => {
    setupMocks('session-1')
    renderHook(() => useGlobalShortcuts())

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', ctrlKey: true }))
    expect(useFileViewPreferencesStore.getState().preferences['conn-1']?.layout).toBe(
      FILE_VIEW_LAYOUT.ICONS,
    )

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', ctrlKey: true }))
    expect(useFileViewPreferencesStore.getState().preferences['conn-1']).toBeUndefined()
  })

  it('Alt+↑ 返回上级目录，Alt+D 进入地址编辑', () => {
    setupMocks('session-1')
    renderHook(() => useGlobalShortcuts())

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true }))
    expect(mockUpdateCurrentPath).toHaveBeenCalledWith('session-1', '/a')
    expect(mockMarkSessionStale).toHaveBeenCalledWith('session-1')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', altKey: true }))
    expect(useUiStore.getState().addressEditingSessionId).toBe('session-1')
  })

  it('Ctrl+F 聚焦并选中过滤输入框', () => {
    setupMocks('session-1')
    const input = document.createElement('input')
    input.setAttribute('data-testid', 'file-filter')
    input.value = 'abc'
    document.body.appendChild(input)
    renderHook(() => useGlobalShortcuts())

    const event = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true })
    window.dispatchEvent(event)

    expect(document.activeElement).toBe(input)
    expect(event.defaultPrevented).toBe(true)
    input.remove()
  })
})
