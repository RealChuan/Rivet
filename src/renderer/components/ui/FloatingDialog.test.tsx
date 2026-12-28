import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FloatingDialog } from './FloatingDialog.js'

function mockRect(
  element: Element,
  rect: { left: number; top: number; width: number; height: number },
): void {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: rect.left,
    y: rect.top,
    left: rect.left,
    top: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    width: rect.width,
    height: rect.height,
    toJSON: () => ({}),
  })
}

function renderDialog(overrides: Partial<ComponentProps<typeof FloatingDialog>> = {}) {
  const onClose = vi.fn()
  const { rerender, unmount } = render(
    <FloatingDialog
      open
      onClose={onClose}
      width={400}
      height={300}
      minWidth={320}
      minHeight={240}
      resizable
      {...overrides}
    >
      <div>content</div>
      <button type="button">action</button>
      <div data-floating-dialog-no-drag>stage</div>
    </FloatingDialog>,
  )
  const dialog = screen.getByRole('dialog')
  const container = screen.getByTestId('floating-dialog-container')
  return { dialog, container, onClose, rerender, unmount }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('FloatingDialog', () => {
  it('starts centered with the configured width and resizable height', () => {
    const { dialog, container } = renderDialog()

    expect(container.style.left).toBe('50%')
    expect(container.style.top).toBe('50%')
    expect(container.style.transform).toBe('translate(-50%, -50%)')
    expect(container.style.width).toBe('400px')
    expect(dialog.style.height).toBe('300px')
    expect(screen.getByTestId('dialog-resize-handle')).not.toBeNull()
  })

  it('drags the window by pointer and clamps it inside the viewport', () => {
    const { dialog, container } = renderDialog()
    mockRect(dialog, { left: 312, top: 234, width: 400, height: 300 })

    fireEvent.pointerDown(dialog, { button: 0, pointerId: 1, clientX: 350, clientY: 250 })
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 450, clientY: 300 })

    expect(container.style.left).toBe('412px')
    expect(container.style.top).toBe('284px')
    expect(container.style.transform).toBe('')

    fireEvent.pointerMove(document, { pointerId: 1, clientX: 5000, clientY: 5000 })
    expect(container.style.left).toBe('608px')
    expect(container.style.top).toBe('452px')

    fireEvent.pointerUp(document, { pointerId: 1 })
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 320, clientY: 240 })
    expect(container.style.left).toBe('608px')
    expect(container.style.top).toBe('452px')
  })

  it('ignores drags starting from interactive controls or excluded regions', () => {
    const { dialog, container } = renderDialog()
    mockRect(dialog, { left: 312, top: 234, width: 400, height: 300 })

    fireEvent.pointerDown(screen.getByRole('button', { name: 'action' }), {
      button: 0,
      pointerId: 1,
      clientX: 350,
      clientY: 250,
    })
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 450, clientY: 300 })
    expect(container.style.left).toBe('50%')
    expect(container.style.transform).toBe('translate(-50%, -50%)')

    fireEvent.pointerDown(screen.getByText('stage'), {
      button: 0,
      pointerId: 2,
      clientX: 350,
      clientY: 250,
    })
    fireEvent.pointerMove(document, { pointerId: 2, clientX: 450, clientY: 300 })
    expect(container.style.left).toBe('50%')
  })

  it('ignores drags starting on a native scrollbar but drags from scroll content', () => {
    const onClose = vi.fn()
    render(
      <FloatingDialog open onClose={onClose} width={400} height={300} contentLayout="flush">
        <div data-testid="scroller" style={{ overflowY: 'auto' }}>
          scrollable content
        </div>
      </FloatingDialog>,
    )
    const dialog = screen.getByRole('dialog')
    const container = screen.getByTestId('floating-dialog-container')
    const scroller = screen.getByTestId('scroller')
    mockRect(dialog, { left: 312, top: 234, width: 400, height: 300 })
    mockRect(scroller, { left: 300, top: 200, width: 120, height: 200 })
    Object.defineProperty(scroller, 'clientWidth', { value: 100, configurable: true })

    fireEvent.pointerDown(scroller, { button: 0, pointerId: 1, clientX: 410, clientY: 250 })
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 500, clientY: 300 })
    expect(container.style.left).toBe('50%')

    fireEvent.pointerDown(scroller, { button: 0, pointerId: 2, clientX: 350, clientY: 250 })
    fireEvent.pointerMove(document, { pointerId: 2, clientX: 450, clientY: 300 })
    expect(container.style.left).not.toBe('50%')
    fireEvent.pointerUp(document, { pointerId: 2 })
  })

  it('does not drag when movable is false', () => {
    const { dialog, container } = renderDialog({ movable: false })
    mockRect(dialog, { left: 312, top: 234, width: 400, height: 300 })

    fireEvent.pointerDown(dialog, { button: 0, pointerId: 1, clientX: 350, clientY: 250 })
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 450, clientY: 300 })
    expect(container.style.left).toBe('50%')
    expect(container.style.width).toBe('400px')
  })

  it('resizes from the handle and clamps to min and viewport bounds', () => {
    const { dialog, container } = renderDialog()
    const handle = screen.getByTestId('dialog-resize-handle')

    fireEvent.pointerDown(handle, { button: 0, pointerId: 3, clientX: 600, clientY: 500 })
    fireEvent.pointerMove(document, { pointerId: 3, clientX: 700, clientY: 550 })
    expect(container.style.width).toBe('500px')
    expect(dialog.style.height).toBe('350px')

    fireEvent.pointerMove(document, { pointerId: 3, clientX: 5000, clientY: 5000 })
    expect(container.style.width).toBe('992px')
    expect(dialog.style.height).toBe('736px')

    fireEvent.pointerMove(document, { pointerId: 3, clientX: 0, clientY: 0 })
    expect(container.style.width).toBe('320px')
    expect(dialog.style.height).toBe('240px')

    fireEvent.pointerUp(document, { pointerId: 3 })
    fireEvent.pointerMove(document, { pointerId: 3, clientX: 900, clientY: 700 })
    expect(container.style.width).toBe('320px')
  })

  it('keeps an explicitly dragged window inside the viewport after resize', () => {
    const { dialog, container } = renderDialog()
    mockRect(dialog, { left: 312, top: 234, width: 400, height: 300 })
    fireEvent.pointerDown(dialog, { button: 0, pointerId: 1, clientX: 350, clientY: 250 })
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 5000, clientY: 5000 })
    fireEvent.pointerUp(document, { pointerId: 1 })
    expect(container.style.left).toBe('608px')

    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
    try {
      fireEvent(window, new Event('resize'))
      expect(container.style.left).toBe('384px')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    }
  })

  it('supports scroll, padded and flush content layouts', () => {
    const { dialog } = renderDialog({ contentLayout: 'scroll', resizable: false })
    expect(dialog.getAttribute('data-layout')).toBe('scroll')
    expect(screen.getByTestId('floating-dialog-body')).not.toBeNull()
    expect(dialog.style.height).toBe('')
  })

  it('renders children directly in flush layout without a resize handle when not resizable', () => {
    const { dialog } = renderDialog({ contentLayout: 'flush', resizable: false })
    expect(dialog.getAttribute('data-layout')).toBe('flush')
    expect(screen.queryByTestId('floating-dialog-body')).toBeNull()
    expect(screen.queryByTestId('dialog-resize-handle')).toBeNull()
    expect(screen.getByText('content')).not.toBeNull()
  })

  it('forwards keyboard events from content', () => {
    const onKeyDown = vi.fn()
    const { dialog } = renderDialog({ onKeyDown })

    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(onKeyDown).toHaveBeenCalledTimes(1)
  })
})
