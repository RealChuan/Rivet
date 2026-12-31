import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import type { FileInfo } from '@shared/types/index.js'
import { FILE_VIEW_LAYOUT, type FileViewLayout } from '@shared/constants/index.js'
import type { SelectionModel } from './use-selection.js'
import { matchesCommand } from '../../../commands/shortcuts.js'
import {
  findTypeAheadMatch,
  isTypeAheadChar,
  TYPE_AHEAD_TIMEOUT_MS,
} from '../utils/list-keyboard.js'
import { navigationDelta, type ArrowKey } from '../virtualization/layout.js'

const ARROW_KEYS: readonly string[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']

function isArrowKey(key: string): key is ArrowKey {
  return ARROW_KEYS.includes(key)
}

/** 翻页步长：详细信息按可视行数，图标布局再乘列数。容器高度拿不到时退化成一行。 */
function pageStep(
  layout: FileViewLayout,
  columns: number,
  rowHeight: number,
  viewportHeight: number,
): number {
  const rows = Math.max(1, Math.floor(viewportHeight / rowHeight))
  return rows * (layout === FILE_VIEW_LAYOUT.ICONS ? columns : 1)
}

export interface FileListKeyboardActions {
  clearFilter?: (() => void) | undefined
  copyPath: (paths: string[]) => void
  copy: (files: FileInfo[]) => void
  cut: (files: FileInfo[]) => void
  paste: (targetPath: string) => void
  canPaste: boolean
  deleteFiles: (files: FileInfo[]) => void
  rename: (file: FileInfo) => void
  activate: (file: FileInfo) => void
  parentDirectory: () => void
}

export interface FileListKeyboardOptions {
  files: FileInfo[]
  selection: SelectionModel
  currentPath: string
  isFilterActive: boolean
  layout: FileViewLayout
  columns: number
  rowHeight: number
  scrollRef: React.RefObject<HTMLDivElement | null>
  listElementRef: React.RefObject<HTMLDivElement | null>
  actions: FileListKeyboardActions
}

export interface FileListKeyboard {
  typeAheadHint: string
  handleKeyDown: (e: React.KeyboardEvent) => void
  handleCompositionStart: () => void
  handleCompositionUpdate: (e: React.CompositionEvent<HTMLDivElement>) => void
  handleCompositionEnd: (e: React.CompositionEvent<HTMLDivElement>) => void
}

/** 文件列表的键盘导航与键入跳转。 */
export function useFileListKeyboard({
  files,
  selection,
  currentPath,
  isFilterActive,
  layout,
  columns,
  rowHeight,
  scrollRef,
  listElementRef,
  actions,
}: FileListKeyboardOptions): FileListKeyboard {
  const [typeAheadHint, setTypeAheadHint] = useState('')
  const typeAheadBufferRef = useRef('')
  const typeAheadAtRef = useRef(0)
  const typeAheadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const composingRef = useRef(false)

  const applyTypeAhead = (input: string) => {
    const now = Date.now()
    const previous =
      now - typeAheadAtRef.current <= TYPE_AHEAD_TIMEOUT_MS ? typeAheadBufferRef.current : ''
    const hadBuffer = previous !== ''
    const buffer = `${previous}${input}`
    if (buffer === '') return

    typeAheadAtRef.current = now
    typeAheadBufferRef.current = buffer
    composingRef.current = false
    setTypeAheadHint(buffer)

    const names = files.map((file) => file.name)
    const focusedIndex = selection.focusedPath
      ? files.findIndex((file) => file.absolutePath === selection.focusedPath)
      : -1
    const count = files.length
    const startIndex =
      hadBuffer && focusedIndex >= 0 ? focusedIndex : count > 0 ? (focusedIndex + 1) % count : 0
    const matchIndex = findTypeAheadMatch(names, buffer, startIndex)
    const matched = matchIndex >= 0 ? files[matchIndex] : undefined
    if (matched !== undefined) {
      selection.select(matched.absolutePath, { ctrl: false, shift: false })
    }

    if (typeAheadTimerRef.current !== null) clearTimeout(typeAheadTimerRef.current)
    typeAheadTimerRef.current = setTimeout(() => {
      typeAheadTimerRef.current = null
      typeAheadBufferRef.current = ''
      setTypeAheadHint('')
    }, TYPE_AHEAD_TIMEOUT_MS)
  }

  useEffect(
    () => () => {
      if (typeAheadTimerRef.current !== null) clearTimeout(typeAheadTimerRef.current)
    },
    [],
  )

  const handleCompositionStart = () => {
    composingRef.current = true
    setTypeAheadHint('')
  }

  const handleCompositionUpdate = (event: React.CompositionEvent<HTMLDivElement>) => {
    setTypeAheadHint(event.data)
  }

  const handleCompositionEnd = (event: React.CompositionEvent<HTMLDivElement>) => {
    const data = event.data
    if (data !== '') applyTypeAhead(data)
    else composingRef.current = false
  }

  const focusedEntry = files.find((file) => file.absolutePath === selection.focusedPath)

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
    // 分组标题等按钮获得焦点时，键盘属于按钮自身（折叠/展开等），不触发列表快捷键。
    if (target instanceof HTMLElement && target.closest('button') !== null) return
    if (composingRef.current || e.nativeEvent.isComposing) return

    if (matchesCommand(e, 'list.contextMenu')) {
      e.preventDefault()
      const active = document.activeElement
      const contextTarget =
        active instanceof HTMLElement && listElementRef.current?.contains(active)
          ? active
          : listElementRef.current
      contextTarget?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }),
      )
      return
    }

    if (e.key === 'Escape') {
      e.preventDefault()
      if (isFilterActive && actions.clearFilter) {
        actions.clearFilter()
      } else {
        selection.clear()
      }
      return
    }

    if (
      isTypeAheadChar(
        e.key,
        { ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey },
        typeAheadBufferRef.current !== '',
      )
    ) {
      e.preventDefault()
      applyTypeAhead(e.key)
      return
    }

    if (matchesCommand(e, 'selection.toggleFocused')) {
      e.preventDefault()
      selection.toggleFocused()
      return
    }

    if (matchesCommand(e, 'selection.copyPath')) {
      e.preventDefault()
      const paths = selection.selectedEntries.map((entry) => entry.absolutePath)
      actions.copyPath(paths.length > 0 ? paths : [currentPath])
      return
    }

    if (matchesCommand(e, 'selection.selectAll')) {
      e.preventDefault()
      selection.selectAll()
      return
    }

    if (matchesCommand(e, 'selection.copy')) {
      e.preventDefault()
      actions.copy(selection.selectedEntries)
      return
    }

    if (matchesCommand(e, 'selection.cut')) {
      e.preventDefault()
      actions.cut(selection.selectedEntries)
      return
    }

    if (matchesCommand(e, 'selection.paste')) {
      e.preventDefault()
      if (actions.canPaste) actions.paste(currentPath)
      return
    }

    if (matchesCommand(e, 'file.delete')) {
      if (selection.selectedEntries.length === 0) return
      e.preventDefault()
      actions.deleteFiles(selection.selectedEntries)
      return
    }

    if (matchesCommand(e, 'file.rename')) {
      if (selection.selectedEntries.length !== 1) return
      const target = focusedEntry ?? selection.selectedEntries[0]
      if (!target) return
      e.preventDefault()
      actions.rename(target)
      return
    }

    if (isArrowKey(e.key)) {
      // Alt+←/→ 是历史导航，交给全局快捷键；这里不能同时移动选择。
      if (e.altKey) return
      const delta = navigationDelta(e.key, { layout, columns })
      if (delta === 0) return
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        selection.moveCursor(delta)
      } else {
        selection.moveFocus(delta, { extend: e.shiftKey })
      }
      return
    }

    switch (e.key) {
      case 'Enter':
        if (!focusedEntry) return
        e.preventDefault()
        actions.activate(focusedEntry)
        return

      case 'Backspace':
        e.preventDefault()
        actions.parentDirectory()
        return

      case 'Home':
        e.preventDefault()
        if (e.ctrlKey || e.metaKey) selection.moveCursorTo('start')
        else selection.focusEdge('start', { extend: e.shiftKey })
        return

      case 'End':
        e.preventDefault()
        if (e.ctrlKey || e.metaKey) selection.moveCursorTo('end')
        else selection.focusEdge('end', { extend: e.shiftKey })
        return

      case 'PageUp':
      case 'PageDown': {
        e.preventDefault()
        const step = pageStep(layout, columns, rowHeight, scrollRef.current?.clientHeight ?? 0)
        selection.moveFocus(e.key === 'PageUp' ? -step : step, { extend: e.shiftKey })
        return
      }

      default:
        return
    }
  }

  return {
    typeAheadHint,
    handleKeyDown,
    handleCompositionStart,
    handleCompositionUpdate,
    handleCompositionEnd,
  }
}
