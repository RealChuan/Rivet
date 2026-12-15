import { create } from 'zustand'
import { STORE_KEY } from '@shared/constants/index.js'
import { configApi } from '../../../api/config.js'

/** connectionId → 书签的远端目录（按添加顺序）。 */
export type BookmarkMap = Record<string, string[]>

export interface BookmarkStore {
  bookmarks: BookmarkMap
  /** 从配置加载一次；失败时保持空表，不阻塞启动。 */
  load: () => Promise<void>
  /** 已有书签则移除，否则追加到末尾。 */
  toggle: (connectionId: string, path: string) => void
  remove: (connectionId: string, path: string) => void
}

/** 配置是 `unknown`，只接受 `string[]` 形态的条目。 */
function normalizeBookmarks(value: unknown): BookmarkMap {
  if (typeof value !== 'object' || value === null) return {}

  const bookmarks: BookmarkMap = {}
  for (const [connectionId, paths] of Object.entries(value)) {
    if (!Array.isArray(paths)) continue
    const valid = paths.filter((path): path is string => typeof path === 'string')
    if (valid.length > 0) bookmarks[connectionId] = valid
  }
  return bookmarks
}

function persist(bookmarks: BookmarkMap): void {
  void configApi.set(STORE_KEY.BOOKMARKS, bookmarks)
}

export const useBookmarkStore = create<BookmarkStore>((set, get) => ({
  bookmarks: {},

  load: async () => {
    try {
      const value = await configApi.get<unknown>(STORE_KEY.BOOKMARKS)
      set({ bookmarks: normalizeBookmarks(value) })
    } catch {
      // 读取失败保持空表：书签是辅助功能，不该拖住启动。
      set({ bookmarks: {} })
    }
  },

  toggle: (connectionId, path) => {
    const current = get().bookmarks[connectionId] ?? []
    const next = current.includes(path)
      ? current.filter((item) => item !== path)
      : [...current, path]

    const bookmarks = { ...get().bookmarks }
    if (next.length === 0) delete bookmarks[connectionId]
    else bookmarks[connectionId] = next

    set({ bookmarks })
    persist(bookmarks)
  },

  remove: (connectionId, path) => {
    const current = get().bookmarks[connectionId] ?? []
    const next = current.filter((item) => item !== path)

    const bookmarks = { ...get().bookmarks }
    if (next.length === 0) delete bookmarks[connectionId]
    else bookmarks[connectionId] = next

    set({ bookmarks })
    persist(bookmarks)
  },
}))
