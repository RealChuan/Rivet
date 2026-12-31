import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryWrapper } from '../../../test-utils/render-with-query-client.js'
import { useLastPathsStore } from '../../session/stores/last-paths.js'
import { useSessionStore } from '../../session/stores/session.js'
import { useDirectoryInvalidation } from './use-directory-invalidation.js'
import { useDirectoryList } from './use-directory-list.js'
import { useDirectoryNavigation } from './use-directory-navigation.js'

const listMock = vi.fn((_sessionId: string, _path: string, _requestId: string) =>
  Promise.resolve({ success: true, value: [] }),
)
const cancelMock = vi.fn((_requestId: string) => Promise.resolve(undefined))
const configSetMock = vi.fn(() => Promise.resolve({ success: true, value: undefined }))

function NavigationHarness() {
  const path = useSessionStore(
    (state) => state.sessions.find((s) => s.sessionId === 's1')?.currentPath ?? '/a',
  )
  const { handleNavigate } = useDirectoryNavigation('s1', path)
  useDirectoryList('s1', path)

  return (
    <button type="button" onClick={() => void handleNavigate('/b')}>
      {path}
    </button>
  )
}

function MutationHarness() {
  const { invalidateSession } = useDirectoryInvalidation()
  useDirectoryList('s1', '/a')

  return (
    <button type="button" onClick={() => void invalidateSession('s1')}>
      mutate
    </button>
  )
}

function renderWithClient(node: React.ReactNode) {
  return render(node, { wrapper: createQueryWrapper() })
}

describe('useDirectoryInvalidation', () => {
  beforeEach(() => {
    listMock.mockClear()
    cancelMock.mockClear()
    configSetMock.mockClear()
    useSessionStore.setState({
      sessions: [
        {
          sessionId: 's1',
          connectionId: 'c1',
          currentPath: '/a',
          isConnected: true,
          isOperating: false,
        },
      ],
      activeSessionId: 's1',
    })
    useLastPathsStore.setState({ lastPaths: {} })
    ;(window as unknown as Record<string, unknown>).electronAPI = {
      protocol: { cancel: cancelMock, list: listMock },
      config: { set: configSetMock },
    }
  })

  it('切目录不给旧路径补请求，也不取消任何请求', async () => {
    renderWithClient(<NavigationHarness />)
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1))

    await userEvent.click(screen.getByRole('button'))

    await waitFor(() => {
      expect(listMock.mock.calls.map((call) => call[1])).toEqual(['/a', '/b'])
    })
    expect(cancelMock).not.toHaveBeenCalled()
  })

  it('写操作后仍立即重取当前目录', async () => {
    renderWithClient(<MutationHarness />)
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1))

    await userEvent.click(screen.getByRole('button'))

    await waitFor(() => {
      expect(listMock.mock.calls.map((call) => call[1])).toEqual(['/a', '/a'])
    })
  })
})
