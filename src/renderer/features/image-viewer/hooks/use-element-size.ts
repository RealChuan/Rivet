import { useEffect, useRef, useState, type RefObject } from 'react'

export interface ElementSize {
  width: number
  height: number
}

interface ObservedElement<E extends HTMLElement> {
  element: E
  observer: ResizeObserver | undefined
}

/**
 * 监听元素尺寸。挂载期间元素可能被替换（如相册 ↔ 单图重建舞台），
 * 每次渲染都检查 ref.current，元素变化时重新测量并重新挂 ResizeObserver；
 * 同一元素不重复挂载，避免滚动等高频重渲染反复创建观察者。
 */
export function useElementSize<E extends HTMLElement>(ref: RefObject<E | null>): ElementSize {
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 })
  const observedRef = useRef<ObservedElement<E> | null>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) {
      observedRef.current?.observer?.disconnect()
      observedRef.current = null
      return
    }
    if (observedRef.current?.element === element) return
    observedRef.current?.observer?.disconnect()

    const measure = (): void => {
      const rect = element.getBoundingClientRect()
      setSize((previous) =>
        previous.width === rect.width && previous.height === rect.height
          ? previous
          : { width: rect.width, height: rect.height },
      )
    }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(element)
    observedRef.current = { element, observer }
  })

  useEffect(
    () => () => {
      observedRef.current?.observer?.disconnect()
      observedRef.current = null
    },
    [],
  )

  return size
}
