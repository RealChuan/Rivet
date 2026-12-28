import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GlassDialog } from './GlassDialog.js'

describe('GlassDialog component', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should export GlassDialog component', () => {
    expect(typeof GlassDialog).toBe('function')
  })

  it('renders the scroll layout with no resize handle by default', () => {
    render(
      <GlassDialog open onClose={vi.fn()}>
        <div>content</div>
      </GlassDialog>,
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('data-layout')).toBe('scroll')
    expect(screen.getByTestId('floating-dialog-body')).not.toBeNull()
    expect(screen.queryByTestId('dialog-resize-handle')).toBeNull()
  })

  it('renders the padded layout and resize handle when resizable', () => {
    render(
      <GlassDialog open onClose={vi.fn()} resizable>
        <div>content</div>
      </GlassDialog>,
    )

    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('data-layout')).toBe('padded')
    expect(dialog.style.height).toBe('400px')
    expect(screen.getByTestId('dialog-resize-handle')).not.toBeNull()
  })

  it('拖拽中卸载组件不泄漏监听器', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')

    const { unmount } = render(
      <GlassDialog open onClose={vi.fn()}>
        <div>content</div>
      </GlassDialog>,
    )

    const dialog = screen.getByRole('dialog')
    fireEvent.pointerDown(dialog, { button: 0, pointerId: 1, clientX: 10, clientY: 10 })

    // 拖拽开始：pointermove/pointerup 监听器已添加到 document
    expect(addSpy).toHaveBeenCalledWith('pointermove', expect.any(Function))
    expect(addSpy).toHaveBeenCalledWith('pointerup', expect.any(Function))

    // 卸载组件（模拟拖拽过程中 dialog 被关闭）
    unmount()

    // 卸载后：pointermove/pointerup 监听器已全部移除（添加数 === 移除数，无泄漏）
    const moveAdded = addSpy.mock.calls.filter(([type]) => type === 'pointermove').length
    const moveRemoved = removeSpy.mock.calls.filter(([type]) => type === 'pointermove').length
    const upAdded = addSpy.mock.calls.filter(([type]) => type === 'pointerup').length
    const upRemoved = removeSpy.mock.calls.filter(([type]) => type === 'pointerup').length
    expect(moveRemoved).toBe(moveAdded)
    expect(upRemoved).toBe(upAdded)
  })
})
