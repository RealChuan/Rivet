import { useCallback, useState } from 'react'
import type { FileInfo } from '@shared/types/index.js'

export interface SelectionModifiers {
  ctrl: boolean
  shift: boolean
}

export interface SelectionMoveOptions {
  /** Shift+方向键：从锚点扩展区间，锚点本身不动 */
  extend?: boolean
}

export interface SelectionModel {
  selectedPaths: ReadonlySet<string>
  anchorPath: string | null
  focusedPath: string | null
  selectedEntries: FileInfo[]
  isSelected: (path: string) => boolean
  select: (path: string, modifiers: SelectionModifiers) => void
  replace: (paths: readonly string[]) => void
  selectAll: () => void
  clear: () => void
  moveFocus: (delta: number, options?: SelectionMoveOptions) => void
  focusEdge: (edge: 'start' | 'end', options?: SelectionMoveOptions) => void
  /** 仅移动键盘光标，不改选中集合与锚点（Ctrl+方向键语义）。 */
  moveCursor: (delta: number) => void
  /** 仅把键盘光标移到首尾，不改选中集合（Ctrl+Home/End 语义）。 */
  moveCursorTo: (edge: 'start' | 'end') => void
  /** 切换当前焦点项的选中状态，并把锚点设为焦点项（Ctrl+Space 语义）。 */
  toggleFocused: () => void
  focus: (path: string) => void
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

/** 列表条目的鼠标选择接线：应用 Ctrl/Meta/Shift 修饰键并聚焦当前条目。 */
export function selectFileItem(
  event: {
    currentTarget: HTMLElement
    ctrlKey: boolean
    metaKey: boolean
    shiftKey: boolean
  },
  selection: SelectionModel,
  path: string,
): void {
  selection.select(path, {
    ctrl: event.ctrlKey || event.metaKey,
    shift: event.shiftKey,
  })
  event.currentTarget.focus()
}

/** 选择模型只认 `absolutePath`，与布局无关。 */
export function useSelection(entries: FileInfo[]): SelectionModel {
  const [knownEntries, setKnownEntries] = useState(entries)
  const [selectedPaths, setSelectedPaths] = useState<ReadonlySet<string>>(() => new Set())
  const [anchorPath, setAnchorPath] = useState<string | null>(null)
  const [focusedPath, setFocusedPath] = useState<string | null>(null)

  // 条目集合变化（刷新/过滤/删除）时裁剪失效路径，保留仍存在的选择与光标；
  // 渲染期同步是仓库既有模式，避免先渲染一帧残留状态再被 effect 清掉。
  if (knownEntries !== entries) {
    setKnownEntries(entries)
    const validPaths = new Set(entries.map((entry) => entry.absolutePath))
    setSelectedPaths((previous) => {
      const next = new Set<string>()
      for (const path of previous) {
        if (validPaths.has(path)) next.add(path)
      }
      return next.size === previous.size ? previous : next
    })
    setFocusedPath((previous) => (previous !== null && validPaths.has(previous) ? previous : null))
    setAnchorPath((previous) => (previous !== null && validPaths.has(previous) ? previous : null))
  }

  const select = useCallback(
    (path: string, modifiers: SelectionModifiers) => {
      setFocusedPath(path)

      if (modifiers.shift && anchorPath) {
        const from = entries.findIndex((entry) => entry.absolutePath === anchorPath)
        const to = entries.findIndex((entry) => entry.absolutePath === path)
        if (from === -1 || to === -1) {
          setSelectedPaths(new Set([path]))
          return
        }
        const start = Math.min(from, to)
        const end = Math.max(from, to)
        setSelectedPaths(new Set(entries.slice(start, end + 1).map((e) => e.absolutePath)))
        return
      }

      if (modifiers.ctrl) {
        setSelectedPaths((prev) => {
          const next = new Set(prev)
          if (next.has(path)) next.delete(path)
          else next.add(path)
          return next
        })
        setAnchorPath(path)
        return
      }

      setSelectedPaths(new Set([path]))
      setAnchorPath(path)
    },
    [anchorPath, entries],
  )

  const replace = useCallback((paths: readonly string[]) => {
    setSelectedPaths(new Set(paths))
    setAnchorPath(paths[0] ?? null)
    setFocusedPath(paths[paths.length - 1] ?? null)
  }, [])

  const selectAll = useCallback(() => {
    setSelectedPaths(new Set(entries.map((entry) => entry.absolutePath)))
    setAnchorPath(entries[0]?.absolutePath ?? null)
    setFocusedPath(entries[entries.length - 1]?.absolutePath ?? null)
  }, [entries])

  const clear = useCallback(() => {
    setSelectedPaths(new Set())
    setAnchorPath(null)
    setFocusedPath(null)
  }, [])

  const applyFocus = useCallback(
    (nextIndex: number, extend: boolean) => {
      const nextPath = entries[nextIndex]?.absolutePath
      if (nextPath === undefined) return

      if (extend && anchorPath) {
        const anchorIndex = entries.findIndex((entry) => entry.absolutePath === anchorPath)
        const from = anchorIndex === -1 ? nextIndex : anchorIndex
        const start = Math.min(from, nextIndex)
        const end = Math.max(from, nextIndex)
        setSelectedPaths(new Set(entries.slice(start, end + 1).map((entry) => entry.absolutePath)))
      } else {
        setSelectedPaths(new Set([nextPath]))
        setAnchorPath(nextPath)
      }
      setFocusedPath(nextPath)
    },
    [anchorPath, entries],
  )

  const moveFocus = useCallback(
    (delta: number, options?: SelectionMoveOptions) => {
      if (delta === 0 || entries.length === 0) return
      // 没有焦点时把首次按键当作「选中第一项」，与资源管理器一致。
      const base = focusedPath
        ? entries.findIndex((entry) => entry.absolutePath === focusedPath)
        : -1
      applyFocus(clamp(base + delta, 0, entries.length - 1), options?.extend === true)
    },
    [applyFocus, entries, focusedPath],
  )

  const focusEdge = useCallback(
    (edge: 'start' | 'end', options?: SelectionMoveOptions) => {
      if (entries.length === 0) return
      applyFocus(edge === 'start' ? 0 : entries.length - 1, options?.extend === true)
    },
    [applyFocus, entries.length],
  )

  const moveCursor = useCallback(
    (delta: number) => {
      if (delta === 0 || entries.length === 0) return
      const base = focusedPath
        ? entries.findIndex((entry) => entry.absolutePath === focusedPath)
        : -1
      const nextIndex = clamp(base + delta, 0, entries.length - 1)
      const next = entries[nextIndex]
      if (next !== undefined) setFocusedPath(next.absolutePath)
    },
    [entries, focusedPath],
  )

  const moveCursorTo = useCallback(
    (edge: 'start' | 'end') => {
      if (entries.length === 0) return
      const next = edge === 'start' ? entries[0] : entries[entries.length - 1]
      if (next !== undefined) setFocusedPath(next.absolutePath)
    },
    [entries],
  )

  const toggleFocused = useCallback(() => {
    if (focusedPath === null) return
    setSelectedPaths((previous) => {
      const next = new Set(previous)
      if (next.has(focusedPath)) next.delete(focusedPath)
      else next.add(focusedPath)
      return next
    })
    setAnchorPath(focusedPath)
  }, [focusedPath])

  const focus = useCallback((path: string) => {
    setFocusedPath(path)
  }, [])

  const isSelected = useCallback((path: string) => selectedPaths.has(path), [selectedPaths])

  return {
    selectedPaths,
    anchorPath,
    focusedPath,
    selectedEntries: entries.filter((entry) => selectedPaths.has(entry.absolutePath)),
    isSelected,
    select,
    replace,
    selectAll,
    clear,
    moveFocus,
    focusEdge,
    moveCursor,
    moveCursorTo,
    toggleFocused,
    focus,
  }
}
