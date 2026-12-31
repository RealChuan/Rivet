import type { Dispatch, RefObject } from 'react'
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type VirtualItem,
  type VirtualizerOptions,
} from '@tanstack/react-virtual'
import { useCallback, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

/** 上下各多渲染几行，滚动时减少空白。 */
const DEFAULT_OVERSCAN = 6

interface UseVirtualRowsOptions {
  rowCount: number
  rowHeight: number
  scrollRef: RefObject<HTMLElement | null>
  overscan?: number
}

interface UseVariableVirtualRowsOptions {
  rowCount: number
  estimateSize: (index: number) => number
  scrollRef: RefObject<HTMLElement | null>
  overscan?: number
}

interface RowVirtualizerOptions {
  count: number
  estimateSize: (index: number) => number
  getScrollElement: () => HTMLElement | null
  overscan: number
}

type RowVirtualizer = Virtualizer<HTMLElement, Element>

/** 同步通知走 `flushSync`，滚动时行必须在同一次绘制里换掉，否则会闪空白。 */
const createOptions = (
  options: RowVirtualizerOptions,
  rerender: Dispatch<number>,
): VirtualizerOptions<HTMLElement, Element> => ({
  ...options,
  observeElementRect,
  observeElementOffset,
  scrollToFn: elementScroll,
  onChange: (_instance, sync) => {
    if (sync) {
      flushSync(() => {
        rerender(0)
      })
      return
    }
    rerender(0)
  },
})

/**
 * TanStack Virtual 的 `useVirtualizer()` 返回的函数无法被安全 memo，React Compiler
 * 只能跳过整个 hook（`react-hooks/incompatible-library`）。这里直接持有所在的
 * `Virtualizer` 类，自己接订阅与重渲染，交给 React 渲染的只有纯数据。
 */
function useRowVirtualizer(options: RowVirtualizerOptions): RowVirtualizer {
  const [, rerender] = useReducer((tick: number) => tick + 1, 0)

  const [virtualizer] = useState(
    () => new Virtualizer<HTMLElement, Element>(createOptions(options, rerender)),
  )

  virtualizer.setOptions(createOptions(options, rerender))

  useLayoutEffect(() => virtualizer._didMount(), [virtualizer])

  useLayoutEffect(() => virtualizer._willUpdate())

  return virtualizer
}

/**
 * 可变行高虚拟化：传输列表使用，按 index 估算高度。
 * 改 `estimateSize` 不会让已有行变高，行高变化后必须调用 `measure()`。
 */
export function useVariableVirtualRows({
  rowCount,
  estimateSize,
  scrollRef,
  overscan,
}: UseVariableVirtualRowsOptions): {
  virtualItems: VirtualItem[]
  totalSize: number
  measure: () => void
} {
  const virtualizer = useRowVirtualizer({
    count: rowCount,
    estimateSize,
    getScrollElement: () => scrollRef.current,
    overscan: overscan ?? DEFAULT_OVERSCAN,
  })

  const measure = useCallback(() => {
    virtualizer.measure()
  }, [virtualizer])

  return {
    virtualItems: virtualizer.getVirtualItems(),
    totalSize: virtualizer.getTotalSize(),
    measure,
  }
}

/** 行级虚拟化：详细信息与图标布局共用，详细信息一行一项、图标布局一行多列。 */
export function useVirtualRows({
  rowCount,
  rowHeight,
  scrollRef,
  overscan,
}: UseVirtualRowsOptions): VirtualItem[] {
  const virtualizer = useRowVirtualizer({
    count: rowCount,
    estimateSize: () => rowHeight,
    getScrollElement: () => scrollRef.current,
    overscan: overscan ?? DEFAULT_OVERSCAN,
  })
  const previousRowHeight = useRef(rowHeight)

  // 虚拟化器不会因 estimateSize 变化重建缓存；固定行高改变时清空既有测量并重排。
  useLayoutEffect(() => {
    if (previousRowHeight.current === rowHeight) return
    previousRowHeight.current = rowHeight
    virtualizer.measure()
  }, [rowHeight, virtualizer])

  return virtualizer.getVirtualItems()
}
