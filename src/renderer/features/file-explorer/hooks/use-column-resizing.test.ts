import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useColumnResizing } from './use-column-resizing.js'

const STORED = { name: 420, kind: 140, size: 130, modifyTime: 200 }

describe('useColumnResizing', () => {
  it('初始化时采用内存中保存的列宽，不被默认自适应覆盖', () => {
    const { result } = renderHook(() => useColumnResizing({ isSftp: false, initialWidths: STORED }))
    const host = document.createElement('div')
    const grid = document.createElement('div')
    grid.setAttribute('role', 'grid')
    Object.defineProperty(grid, 'clientWidth', { value: 800, configurable: true })
    host.appendChild(grid)

    act(() => {
      result.current.containerRef(host)
    })

    expect(result.current.columnWidths.name).toBe(420)
    expect(result.current.columnWidths.permissions).toBe(0)
    expect(result.current.columnWidths.owner).toBe(0)
  })

  it('默认列宽收紧，最后一列不吸收剩余宽度', () => {
    const { result } = renderHook(() => useColumnResizing({ isSftp: false }))

    expect(result.current.columnWidths.size).toBe(90)
    expect(result.current.columnWidths.modifyTime).toBe(160)
  })

  it('容器在数据加载后才挂载时，按列表可视宽度重新分配名称列', () => {
    const { result } = renderHook(() => useColumnResizing({ isSftp: true }))
    const host = document.createElement('div')
    const grid = document.createElement('div')
    grid.setAttribute('role', 'grid')
    Object.defineProperty(grid, 'clientWidth', { value: 800, configurable: true })
    host.appendChild(grid)

    act(() => {
      result.current.containerRef(host)
    })

    const widths = result.current.columnWidths
    expect(widths.modifyTime).toBe(160)
    expect(widths.name).toBe(800 - (115 + 115 + 95 + 90 + 160 + 6 * 5))
  })

  it('拖拽结束后提交一次最新列宽', () => {
    const onWidthsCommit = vi.fn()
    const { result } = renderHook(() => useColumnResizing({ isSftp: false, onWidthsCommit }))

    act(() => result.current.handleResizeStart('name', 100, 300))
    act(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: 150 }))
    })
    expect(result.current.columnWidths.name).toBe(350)

    act(() => {
      document.dispatchEvent(new MouseEvent('mouseup'))
    })
    expect(onWidthsCommit).toHaveBeenCalledTimes(1)
    expect(onWidthsCommit.mock.calls[0]?.[0]).toMatchObject({ name: 350 })
  })
})
