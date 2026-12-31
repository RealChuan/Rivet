import { useCallback, useState } from 'react'

const MAX_REMEMBERED_SCOPES = 500
const EMPTY_KEYS: ReadonlySet<string> = new Set()

/** 折叠状态只存在本次运行内存中，按 (会话, 目录, 分组字段) 记忆；超出上限按最早写入淘汰。 */
const rememberedCollapsed = new Map<string, ReadonlySet<string>>()

export function clearGroupCollapseMemory(): void {
  rememberedCollapsed.clear()
}

interface CollapseState {
  scopeKey: string
  keys: ReadonlySet<string>
}

export interface GroupCollapseModel {
  collapsedKeys: ReadonlySet<string>
  toggleGroup: (groupKey: string) => void
}

/**
 * 分组折叠状态。scopeKey 为空串表示当前未分组，此时不记录、不折叠。
 * 切换目录/分组字段取回该 scope 之前的折叠集合；文件变化不影响已折叠的组 key。
 */
export function useGroupCollapse(scopeKey: string): GroupCollapseModel {
  const [state, setState] = useState<CollapseState>(() => ({
    scopeKey,
    keys: scopeKey === '' ? EMPTY_KEYS : (rememberedCollapsed.get(scopeKey) ?? EMPTY_KEYS),
  }))

  if (state.scopeKey !== scopeKey) {
    setState({
      scopeKey,
      keys: scopeKey === '' ? EMPTY_KEYS : (rememberedCollapsed.get(scopeKey) ?? EMPTY_KEYS),
    })
  }

  const collapsedKeys =
    state.scopeKey === scopeKey
      ? state.keys
      : scopeKey === ''
        ? EMPTY_KEYS
        : (rememberedCollapsed.get(scopeKey) ?? EMPTY_KEYS)

  const toggleGroup = useCallback(
    (groupKey: string) => {
      if (scopeKey === '') return
      setState((previous) => {
        const base =
          previous.scopeKey === scopeKey
            ? previous.keys
            : (rememberedCollapsed.get(scopeKey) ?? EMPTY_KEYS)
        const next = new Set(base)
        if (next.has(groupKey)) next.delete(groupKey)
        else next.add(groupKey)

        rememberedCollapsed.delete(scopeKey)
        if (next.size > 0) {
          rememberedCollapsed.set(scopeKey, next)
          if (rememberedCollapsed.size > MAX_REMEMBERED_SCOPES) {
            const oldest = rememberedCollapsed.keys().next().value
            if (oldest !== undefined) rememberedCollapsed.delete(oldest)
          }
        }
        return { scopeKey, keys: next }
      })
    },
    [scopeKey],
  )

  return { collapsedKeys, toggleGroup }
}
