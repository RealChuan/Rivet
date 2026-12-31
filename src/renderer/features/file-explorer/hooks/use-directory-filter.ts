import { useCallback, useState } from 'react'
import type { FileKind } from '@shared/constants/index.js'
import { EMPTY_DIRECTORY_FILTER, type DirectoryFilter } from '../utils/directory-filter.js'

const MAX_REMEMBERED_FILTERS = 500

/** 本次运行内按目录记住过滤条件；键含会话 ID，最多保留最近 500 个目录，超出按最早写入淘汰。 */
const rememberedFilters = new Map<string, DirectoryFilter>()

export function clearDirectoryFilterMemory(): void {
  rememberedFilters.clear()
}

function rememberFilter(scopeKey: string, filter: DirectoryFilter): void {
  rememberedFilters.delete(scopeKey)
  if (filter.query === '' && filter.kind === undefined) return
  rememberedFilters.set(scopeKey, filter)
  if (rememberedFilters.size > MAX_REMEMBERED_FILTERS) {
    const oldest = rememberedFilters.keys().next().value
    if (oldest !== undefined) rememberedFilters.delete(oldest)
  }
}

interface FilterState {
  scopeKey: string
  filter: DirectoryFilter
}

export interface UseDirectoryFilterReturn {
  filter: DirectoryFilter
  setQuery: (query: string) => void
  setKind: (kind: FileKind | undefined) => void
}

/**
 * 目录过滤状态：每个目录（scopeKey）各自记住查询与类型；
 * 切目录取回该目录上次的条件，从未访问过的目录为空。
 */
export function useDirectoryFilter(scopeKey: string): UseDirectoryFilterReturn {
  const [state, setState] = useState<FilterState>(() => ({
    scopeKey,
    filter: rememberedFilters.get(scopeKey) ?? EMPTY_DIRECTORY_FILTER,
  }))

  if (state.scopeKey !== scopeKey) {
    setState({ scopeKey, filter: rememberedFilters.get(scopeKey) ?? EMPTY_DIRECTORY_FILTER })
  }

  const filter =
    state.scopeKey === scopeKey
      ? state.filter
      : (rememberedFilters.get(scopeKey) ?? EMPTY_DIRECTORY_FILTER)

  const update = useCallback(
    (patch: Partial<DirectoryFilter>) => {
      setState((previous) => {
        const base =
          previous.scopeKey === scopeKey
            ? previous.filter
            : (rememberedFilters.get(scopeKey) ?? EMPTY_DIRECTORY_FILTER)
        const next = { ...base, ...patch }
        rememberFilter(scopeKey, next)
        return { scopeKey, filter: next }
      })
    },
    [scopeKey],
  )

  const setQuery = useCallback((query: string) => update({ query }), [update])
  const setKind = useCallback((kind: FileKind | undefined) => update({ kind }), [update])

  return { filter, setQuery, setKind }
}
