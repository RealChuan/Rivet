import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useNavigationHistoryStore } from '../stores/navigation-history.js'
import { useDirectoryNavigationCommand } from './use-directory-navigation-command.js'

const mocks = vi.hoisted(() => ({
  updateCurrentPath: vi.fn(),
  markSessionStale: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../session/stores/session.js', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ updateCurrentPath: mocks.updateCurrentPath }),
}))

vi.mock('./use-directory-invalidation.js', () => ({
  useDirectoryInvalidation: () => ({ markSessionStale: mocks.markSessionStale }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  useNavigationHistoryStore.setState({ histories: {} })
})

describe('useDirectoryNavigationCommand', () => {
  it('navigate 同时更新当前路径并标脏目录缓存', async () => {
    const { result } = renderHook(() => useDirectoryNavigationCommand())

    await act(async () => {
      await result.current.navigate('s1', '/a')
    })

    expect(mocks.updateCurrentPath).toHaveBeenCalledWith('s1', '/a')
    expect(mocks.markSessionStale).toHaveBeenCalledWith('s1')
  })

  it('goParent 在根目录不动作，否则跳到父目录', async () => {
    const { result } = renderHook(() => useDirectoryNavigationCommand())

    await act(async () => {
      await result.current.goParent('s1', '/')
    })
    expect(mocks.updateCurrentPath).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.goParent('s1', '/a/b')
    })
    expect(mocks.updateCurrentPath).toHaveBeenCalledWith('s1', '/a')
    expect(mocks.markSessionStale).toHaveBeenCalledWith('s1')
  })

  it('stepHistory 在历史栈内移动游标并导航', async () => {
    useNavigationHistoryStore.setState({
      histories: { c1: { paths: ['/a', '/b'], index: 1 } },
    })
    const { result } = renderHook(() => useDirectoryNavigationCommand())

    await act(async () => {
      await result.current.stepHistory('s1', 'c1', -1)
    })

    expect(mocks.updateCurrentPath).toHaveBeenCalledWith('s1', '/a')
    expect(mocks.markSessionStale).toHaveBeenCalledWith('s1')
    expect(useNavigationHistoryStore.getState().histories.c1?.index).toBe(0)
  })

  it('stepHistory 无历史可走时不导航', async () => {
    const { result } = renderHook(() => useDirectoryNavigationCommand())

    await act(async () => {
      await result.current.stepHistory('s1', 'c1', 1)
    })

    expect(mocks.updateCurrentPath).not.toHaveBeenCalled()
    expect(mocks.markSessionStale).not.toHaveBeenCalled()
  })
})
