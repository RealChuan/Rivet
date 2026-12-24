import type React from 'react'
import { useEffect, useRef, useState } from 'react'

export interface FloatingWindowSize {
  width: number
  height: number
}

export interface FloatingWindowPosition {
  x: number
  y: number
}

export interface UseFloatingWindowOptions {
  initialSize: FloatingWindowSize
  minSize: FloatingWindowSize
  resizable: boolean
  movable?: boolean
  dragExcludeSelector?: string
}

export interface UseFloatingWindowResult {
  dialogRef: React.RefObject<HTMLDivElement | null>
  containerStyle: React.CSSProperties
  contentStyle: React.CSSProperties | undefined
  isDragging: boolean
  isResizing: boolean
  handleDragPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
  handleResizePointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
}

type InteractionKind = 'drag' | 'resize'

type InteractionData =
  | {
      kind: 'drag'
      pointerId: number
      startX: number
      startY: number
      originX: number
      originY: number
      width: number
      height: number
    }
  | {
      kind: 'resize'
      pointerId: number
      startX: number
      startY: number
      originWidth: number
      originHeight: number
    }

/** 窗口与视口边缘留白，拖动与缩放共用，避免贴边或把手被裁切。 */
const VIEWPORT_PADDING = 16

/** 交互控件与显式标记的排除区域不触发窗口拖动。 */
const DEFAULT_DRAG_EXCLUDE_SELECTOR =
  'button, input, textarea, select, a, [contenteditable="true"], [role="separator"], [data-floating-dialog-no-drag]'

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

/** 指针落在可滚动容器的原生滚动条区域时，不应触发窗口拖动。 */
function isPointerOnScrollbar(
  event: React.PointerEvent<HTMLDivElement>,
  target: Element,
  currentTarget: HTMLDivElement,
): boolean {
  if (target === currentTarget) return false
  const style = window.getComputedStyle(target)
  const scrollableY = style.overflowY === 'auto' || style.overflowY === 'scroll'
  const scrollableX = style.overflowX === 'auto' || style.overflowX === 'scroll'
  if (!scrollableY && !scrollableX) return false
  const rect = target.getBoundingClientRect()
  const onVerticalScrollbar =
    scrollableY && target.clientWidth > 0 && event.clientX >= rect.left + target.clientWidth
  const onHorizontalScrollbar =
    scrollableX && target.clientHeight > 0 && event.clientY >= rect.top + target.clientHeight
  return onVerticalScrollbar || onHorizontalScrollbar
}

/**
 * 浮窗几何状态：位置、尺寸、拖动与右下角缩放。
 * 位置为 `null` 时由 CSS 居中；拖动后改为显式坐标并始终夹紧在视口内。
 */
export function useFloatingWindow({
  initialSize,
  minSize,
  resizable,
  movable = true,
  dragExcludeSelector = DEFAULT_DRAG_EXCLUDE_SELECTOR,
}: UseFloatingWindowOptions): UseFloatingWindowResult {
  const dialogRef = useRef<HTMLDivElement>(null)
  const interactionRef = useRef<InteractionData | null>(null)
  const [size, setSize] = useState<FloatingWindowSize>(initialSize)
  const [position, setPosition] = useState<FloatingWindowPosition | null>(null)
  const [interaction, setInteraction] = useState<InteractionKind | null>(null)

  const handleDragPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!movable || event.button !== 0 || interactionRef.current) return
    const target = event.target
    if (target instanceof Element && target.closest(dragExcludeSelector)) return
    if (target instanceof Element && isPointerOnScrollbar(event, target, event.currentTarget)) {
      return
    }

    const rect = dialogRef.current?.getBoundingClientRect()
    const hasMeasuredRect = rect !== undefined && rect.width > 0 && rect.height > 0
    const width = hasMeasuredRect ? rect.width : initialSize.width
    const height = hasMeasuredRect ? rect.height : initialSize.height
    const originX = hasMeasuredRect ? rect.left : (window.innerWidth - width) / 2
    const originY = hasMeasuredRect ? rect.top : (window.innerHeight - height) / 2

    interactionRef.current = {
      kind: 'drag',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX,
      originY,
      width,
      height,
    }
    setInteraction('drag')
    event.preventDefault()
  }

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!resizable || event.button !== 0 || interactionRef.current) return
    event.preventDefault()
    event.stopPropagation()
    interactionRef.current = {
      kind: 'resize',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originWidth: size.width,
      originHeight: size.height,
    }
    setInteraction('resize')
  }

  useEffect(() => {
    if (!interaction) return

    const handlePointerMove = (event: PointerEvent): void => {
      const current = interactionRef.current
      if (current?.pointerId !== event.pointerId) return

      if (current.kind === 'drag') {
        const maxX = Math.max(
          VIEWPORT_PADDING,
          window.innerWidth - current.width - VIEWPORT_PADDING,
        )
        const maxY = Math.max(
          VIEWPORT_PADDING,
          window.innerHeight - current.height - VIEWPORT_PADDING,
        )
        setPosition({
          x: clamp(current.originX + event.clientX - current.startX, VIEWPORT_PADDING, maxX),
          y: clamp(current.originY + event.clientY - current.startY, VIEWPORT_PADDING, maxY),
        })
        return
      }

      const maxWidth = Math.max(minSize.width, window.innerWidth - VIEWPORT_PADDING * 2)
      const maxHeight = Math.max(minSize.height, window.innerHeight - VIEWPORT_PADDING * 2)
      const width = clamp(
        current.originWidth + event.clientX - current.startX,
        minSize.width,
        maxWidth,
      )
      const height = clamp(
        current.originHeight + event.clientY - current.startY,
        minSize.height,
        maxHeight,
      )
      setSize({ width, height })
      setPosition((previous) => {
        if (!previous) return previous
        return {
          x: clamp(
            previous.x,
            VIEWPORT_PADDING,
            Math.max(VIEWPORT_PADDING, window.innerWidth - width - VIEWPORT_PADDING),
          ),
          y: clamp(
            previous.y,
            VIEWPORT_PADDING,
            Math.max(VIEWPORT_PADDING, window.innerHeight - height - VIEWPORT_PADDING),
          ),
        }
      })
    }

    const handlePointerEnd = (event: PointerEvent): void => {
      const current = interactionRef.current
      if (current?.pointerId !== event.pointerId) return
      interactionRef.current = null
      setInteraction(null)
    }

    document.addEventListener('pointermove', handlePointerMove)
    document.addEventListener('pointerup', handlePointerEnd)
    document.addEventListener('pointercancel', handlePointerEnd)

    return () => {
      document.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('pointerup', handlePointerEnd)
      document.removeEventListener('pointercancel', handlePointerEnd)
    }
  }, [interaction, minSize.width, minSize.height])

  useEffect(() => {
    const handleViewportResize = (): void => {
      if (resizable) {
        const maxWidth = Math.max(minSize.width, window.innerWidth - VIEWPORT_PADDING * 2)
        const maxHeight = Math.max(minSize.height, window.innerHeight - VIEWPORT_PADDING * 2)
        setSize((previous) => ({
          width: Math.min(previous.width, maxWidth),
          height: Math.min(previous.height, maxHeight),
        }))
      }
      setPosition((previous) => {
        if (!previous) return previous
        const rect = dialogRef.current?.getBoundingClientRect()
        const width = rect !== undefined && rect.width > 0 ? rect.width : size.width
        const height = rect !== undefined && rect.height > 0 ? rect.height : size.height
        return {
          x: clamp(
            previous.x,
            VIEWPORT_PADDING,
            Math.max(VIEWPORT_PADDING, window.innerWidth - width - VIEWPORT_PADDING),
          ),
          y: clamp(
            previous.y,
            VIEWPORT_PADDING,
            Math.max(VIEWPORT_PADDING, window.innerHeight - height - VIEWPORT_PADDING),
          ),
        }
      })
    }

    window.addEventListener('resize', handleViewportResize)
    return () => window.removeEventListener('resize', handleViewportResize)
  }, [resizable, minSize.width, minSize.height, size.width, size.height])

  const containerStyle: React.CSSProperties = {
    width: `${resizable ? size.width : initialSize.width}px`,
    ...(position
      ? { left: `${position.x}px`, top: `${position.y}px` }
      : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }),
  }

  const contentStyle: React.CSSProperties | undefined = resizable
    ? { height: `${size.height}px` }
    : undefined

  return {
    dialogRef,
    containerStyle,
    contentStyle,
    isDragging: interaction === 'drag',
    isResizing: interaction === 'resize',
    handleDragPointerDown,
    handleResizePointerDown,
  }
}
