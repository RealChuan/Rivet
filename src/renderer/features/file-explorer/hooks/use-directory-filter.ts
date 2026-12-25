import { useCallback, useState } from 'react'
import type { FileKind } from '@shared/constants/index.js'
import { EMPTY_DIRECTORY_FILTER, type DirectoryFilter } from '../utils/directory-filter.js'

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
 * 目录过滤状态。scopeKey 变化（切目录/会话）时用 React 的“渲染期调整状态”模式重置：
 * 当次渲染先按空条件渲染，并把新 scope 的空条件写回 state，切回旧目录也不会恢复旧过滤条件。
 */
export function useDirectoryFilter(scopeKey: string): UseDirectoryFilterReturn {
  const [state, setState] = useState<FilterState>(() => ({
    scopeKey,
    filter: EMPTY_DIRECTORY_FILTER,
  }))

  if (state.scopeKey !== scopeKey) {
    setState({ scopeKey, filter: EMPTY_DIRECTORY_FILTER })
  }

  const filter = state.scopeKey === scopeKey ? state.filter : EMPTY_DIRECTORY_FILTER

  const update = useCallback(
    (patch: Partial<DirectoryFilter>) => {
      setState((previous) => ({
        scopeKey,
        filter: {
          ...(previous.scopeKey === scopeKey ? previous.filter : EMPTY_DIRECTORY_FILTER),
          ...patch,
        },
      }))
    },
    [scopeKey],
  )

  const setQuery = useCallback((query: string) => update({ query }), [update])
  const setKind = useCallback((kind: FileKind | undefined) => update({ kind }), [update])

  return { filter, setQuery, setKind }
}
