import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORE_KEY } from '@shared/constants/index.js'
import { useBookmarkStore } from './bookmarks.js'

const mockConfigGet = vi.fn()
const mockConfigSet = vi.fn()

vi.stubGlobal('window', {
  electronAPI: {
    config: { get: mockConfigGet, set: mockConfigSet },
  },
})

beforeEach(() => {
  mockConfigGet.mockReset()
  mockConfigSet.mockReset()
  mockConfigSet.mockResolvedValue({ success: true, value: undefined })
  useBookmarkStore.setState({ bookmarks: {} })
})

describe('bookmarks store', () => {
  it('加载时丢弃形态不对的条目', async () => {
    mockConfigGet.mockResolvedValue({
      success: true,
      value: { c1: ['/a', 3, '/b'], c2: 'not-an-array', c3: [] },
    })

    await useBookmarkStore.getState().load()

    expect(useBookmarkStore.getState().bookmarks).toEqual({ c1: ['/a', '/b'] })
  })

  it('toggle 添加后立即持久化', () => {
    useBookmarkStore.getState().toggle('c1', '/a')

    expect(useBookmarkStore.getState().bookmarks).toEqual({ c1: ['/a'] })
    expect(mockConfigSet).toHaveBeenCalledWith(STORE_KEY.BOOKMARKS, { c1: ['/a'] })
  })

  it('toggle 已书签项时移除，空列表删除连接键', () => {
    useBookmarkStore.setState({ bookmarks: { c1: ['/a'] } })

    useBookmarkStore.getState().toggle('c1', '/a')

    expect(useBookmarkStore.getState().bookmarks).toEqual({})
    expect(mockConfigSet).toHaveBeenCalledWith(STORE_KEY.BOOKMARKS, {})
  })

  it('remove 只删除指定路径', () => {
    useBookmarkStore.setState({ bookmarks: { c1: ['/a', '/b'] } })

    useBookmarkStore.getState().remove('c1', '/a')

    expect(useBookmarkStore.getState().bookmarks).toEqual({ c1: ['/b'] })
  })
})
