import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import {
  createQueryWrapper,
  renderWithQueryClient,
} from '../../../test-utils/render-with-query-client.js'
import { useDirectoryList } from './use-directory-list.js'

const listMock = vi.fn(
  (
    _sessionId: string,
    _path: string,
    _requestId: string,
  ): Promise<{ success: boolean; value: FileInfo[] }> =>
    Promise.resolve({ success: true, value: [] }),
)
const cancelMock = vi.fn((_requestId: string) => Promise.resolve(undefined))

function Probe() {
  useDirectoryList('s1', '/')
  return null
}

describe('useDirectoryList', () => {
  beforeEach(() => {
    listMock.mockClear()
    cancelMock.mockClear()
    ;(window as unknown as Record<string, unknown>).electronAPI = {
      protocol: { cancel: cancelMock, list: listMock },
    }
  })

  it('StrictMode 首挂载只发一次 list，且不产生取消', async () => {
    renderWithQueryClient(
      <StrictMode>
        <Probe />
      </StrictMode>,
    )

    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(listMock).toHaveBeenCalledTimes(1)
    expect(cancelMock).not.toHaveBeenCalled()
  })

  it('加载中重复渲染时返回同一个空数组引用', () => {
    listMock.mockImplementationOnce(() => new Promise(() => undefined))

    const { result, rerender } = renderHook(
      ({ tick }: { tick: number }) => {
        void tick
        return useDirectoryList('s1', '/').files
      },
      { wrapper: createQueryWrapper(), initialProps: { tick: 0 } },
    )
    const first = result.current

    rerender({ tick: 1 })

    expect(result.current).toBe(first)
  })

  it('切换路径时不展示上一路径的条目', async () => {
    let resolveSlow: (value: { success: boolean; value: FileInfo[] }) => void = () => undefined
    listMock.mockResolvedValueOnce({
      success: true,
      value: [
        {
          name: 'old',
          type: 'file',
          size: 1,
          modifyTime: 0,
          absolutePath: '/old',
          isHidden: false,
        },
      ],
    })
    listMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSlow = resolve
        }),
    )
    const { result, rerender } = renderHook(({ path }) => useDirectoryList('s1', path), {
      wrapper: createQueryWrapper(),
      initialProps: { path: '/' },
    })
    await waitFor(() => expect(result.current.files).toHaveLength(1))

    rerender({ path: '/slow' })
    expect(result.current.files).toEqual([])
    expect(result.current.isLoading).toBe(true)
    act(() => {
      resolveSlow({ success: true, value: [] })
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.files).toEqual([])
  })

  it('加载完成后重复渲染 files 仍保持同一引用', async () => {
    listMock.mockResolvedValueOnce({
      success: true,
      value: [
        {
          name: 'docs',
          type: 'directory',
          size: 0,
          modifyTime: 0,
          absolutePath: '/docs',
          isHidden: false,
        },
      ],
    })

    const { result, rerender } = renderHook(
      ({ tick }: { tick: number }) => {
        void tick
        return useDirectoryList('s1', '/').files
      },
      { wrapper: createQueryWrapper(), initialProps: { tick: 0 } },
    )
    await waitFor(() => expect(result.current).toHaveLength(1))
    const loaded = result.current

    rerender({ tick: 1 })
    rerender({ tick: 2 })

    expect(result.current).toBe(loaded)
  })
})
