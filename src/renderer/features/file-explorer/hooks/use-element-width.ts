import { useEffect, useRef, useState, type RefObject } from 'react'

/**
 * 监听元素内容宽度。ref 指向的元素可能晚于 hook 挂载才出现（加载态、布局切换），
 * 所以每次渲染都检查 ref.current，元素变化时重新挂 ResizeObserver。
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  const observedRef = useRef<HTMLElement | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  // 不设依赖数组：需要察觉 ref.current 的晚绑定；元素未变时不重建 observer。
  useEffect(() => {
    const element = ref.current
    if (!element) {
      cleanupRef.current?.()
      cleanupRef.current = null
      observedRef.current = null
      return
    }
    if (observedRef.current === element) return

    cleanupRef.current?.()
    observedRef.current = element

    const frame = requestAnimationFrame(() => setWidth(element.clientWidth))
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setWidth(entry.contentRect.width)
    })
    observer.observe(element)

    cleanupRef.current = () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      if (observedRef.current === element) observedRef.current = null
    }
  })

  useEffect(
    () => () => {
      cleanupRef.current?.()
      cleanupRef.current = null
    },
    [],
  )

  return width
}
