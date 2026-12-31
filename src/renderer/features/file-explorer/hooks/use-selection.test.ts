import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { useSelection } from './use-selection.js'

const entries: FileInfo[] = ['a', 'b', 'c', 'd', 'e'].map((name) => ({
  name,
  type: 'file',
  size: 1,
  modifyTime: 0,
  absolutePath: `/${name}`,
  isHidden: false,
}))

const NONE = { ctrl: false, shift: false }

describe('useSelection', () => {
  it('单击替换选中并设置锚点', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/b', NONE))

    expect([...result.current.selectedPaths]).toEqual(['/b'])
    expect(result.current.anchorPath).toBe('/b')
    expect(result.current.focusedPath).toBe('/b')
  })

  it('Ctrl 点击切换单项且锚点跟随', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/a', NONE))
    act(() => result.current.select('/c', { ctrl: true, shift: false }))
    expect([...result.current.selectedPaths].sort()).toEqual(['/a', '/c'])
    expect(result.current.anchorPath).toBe('/c')

    act(() => result.current.select('/a', { ctrl: true, shift: false }))
    expect([...result.current.selectedPaths]).toEqual(['/c'])
  })

  it('Shift 点击按 entries 顺序选中区间，锚点不变', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/b', NONE))
    act(() => result.current.select('/d', { ctrl: false, shift: true }))

    expect([...result.current.selectedPaths]).toEqual(['/b', '/c', '/d'])
    expect(result.current.anchorPath).toBe('/b')
  })

  it('反向 Shift 选择结果与正向一致', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/d', NONE))
    act(() => result.current.select('/b', { ctrl: false, shift: true }))

    expect([...result.current.selectedPaths]).toEqual(['/b', '/c', '/d'])
  })

  it('replace 替换选中集并把锚点/焦点设到首尾', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.replace(['/b', '/c']))
    expect([...result.current.selectedPaths]).toEqual(['/b', '/c'])
    expect(result.current.anchorPath).toBe('/b')
    expect(result.current.focusedPath).toBe('/c')

    act(() => result.current.replace([]))
    expect(result.current.selectedPaths.size).toBe(0)
    expect(result.current.anchorPath).toBeNull()
  })

  it('selectAll 选中全部，clear 清空锚点与焦点', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.selectAll())
    expect(result.current.selectedEntries).toHaveLength(5)
    expect(result.current.anchorPath).toBe('/a')
    expect(result.current.focusedPath).toBe('/e')

    act(() => result.current.clear())
    expect(result.current.selectedPaths.size).toBe(0)
    expect(result.current.anchorPath).toBeNull()
    expect(result.current.focusedPath).toBeNull()
  })

  it('moveFocus 在两端钳制', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/a', NONE))
    act(() => result.current.moveFocus(-1))
    expect(result.current.focusedPath).toBe('/a')

    act(() => result.current.moveFocus(10))
    expect(result.current.focusedPath).toBe('/e')
  })

  it('没有焦点时首次方向键选中第一项', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.moveFocus(-1))
    expect(result.current.focusedPath).toBe('/a')

    act(() => result.current.moveFocus(2))
    expect(result.current.focusedPath).toBe('/c')
  })

  it('Shift 扩展从锚点连成区间，锚点保持不变', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/b', NONE))
    act(() => result.current.moveFocus(2, { extend: true }))

    expect([...result.current.selectedPaths]).toEqual(['/b', '/c', '/d'])
    expect(result.current.anchorPath).toBe('/b')
    expect(result.current.focusedPath).toBe('/d')

    act(() => result.current.moveFocus(-1, { extend: true }))
    expect([...result.current.selectedPaths]).toEqual(['/b', '/c'])
  })

  it('focusEdge 跳到首尾并把选择替换为单项', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.focusEdge('end'))
    expect(result.current.focusedPath).toBe('/e')
    expect([...result.current.selectedPaths]).toEqual(['/e'])

    act(() => result.current.focusEdge('start', { extend: true }))
    expect([...result.current.selectedPaths]).toEqual(['/a', '/b', '/c', '/d', '/e'])
  })

  it('selectedEntries 保持 entries 顺序', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.replace(['/d', '/b']))

    expect(result.current.selectedEntries.map((entry) => entry.name)).toEqual(['b', 'd'])
  })

  it('moveCursor 只移动焦点，不改变选择与锚点', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/b', NONE))
    act(() => result.current.moveCursor(2))

    expect(result.current.focusedPath).toBe('/d')
    expect([...result.current.selectedPaths]).toEqual(['/b'])
    expect(result.current.anchorPath).toBe('/b')
  })

  it('moveCursorTo 与 toggleFocused 支持仅键盘多选', () => {
    const { result } = renderHook(() => useSelection(entries))

    act(() => result.current.select('/a', NONE))
    act(() => result.current.moveCursor(1))
    expect(result.current.focusedPath).toBe('/b')

    act(() => result.current.toggleFocused())
    expect([...result.current.selectedPaths]).toEqual(['/a', '/b'])
    expect(result.current.anchorPath).toBe('/b')

    act(() => result.current.toggleFocused())
    expect([...result.current.selectedPaths]).toEqual(['/a'])

    act(() => result.current.moveCursorTo('end'))
    expect(result.current.focusedPath).toBe('/e')
    expect([...result.current.selectedPaths]).toEqual(['/a'])
  })

  it('entries 变化时裁剪已消失的选择、焦点与锚点', () => {
    const { result, rerender } = renderHook(({ list }) => useSelection(list), {
      initialProps: { list: entries },
    })

    act(() => result.current.replace(['/b', '/d']))
    rerender({ list: entries.filter((entry) => entry.name !== 'b' && entry.name !== 'd') })

    expect(result.current.selectedPaths.size).toBe(0)
    expect(result.current.focusedPath).toBeNull()
    expect(result.current.anchorPath).toBeNull()
  })

  it('entries 变化时保留仍存在的选择', () => {
    const { result, rerender } = renderHook(({ list }) => useSelection(list), {
      initialProps: { list: entries },
    })

    act(() => result.current.replace(['/b', '/c']))
    rerender({ list: entries.filter((entry) => entry.name !== 'b') })

    expect([...result.current.selectedPaths]).toEqual(['/c'])
    expect(result.current.focusedPath).toBe('/c')
    expect(result.current.anchorPath).toBeNull()
  })
})
