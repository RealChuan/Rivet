import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearGroupCollapseMemory, useGroupCollapse } from './use-group-collapse.js'

beforeEach(() => {
  clearGroupCollapseMemory()
})

describe('useGroupCollapse', () => {
  it('切换组的折叠状态并支持多组', () => {
    const { result } = renderHook(() => useGroupCollapse('s1\0/\0kind'))

    act(() => result.current.toggleGroup('kind:document'))
    expect([...result.current.collapsedKeys]).toEqual(['kind:document'])

    act(() => result.current.toggleGroup('kind:image'))
    expect([...result.current.collapsedKeys].sort()).toEqual(['kind:document', 'kind:image'])

    act(() => result.current.toggleGroup('kind:document'))
    expect([...result.current.collapsedKeys]).toEqual(['kind:image'])
  })

  it('按 scope 记忆并在切回时恢复', () => {
    const { result, rerender } = renderHook(({ scope }) => useGroupCollapse(scope), {
      initialProps: { scope: 's1\0/\0kind' },
    })

    act(() => result.current.toggleGroup('kind:document'))

    rerender({ scope: 's1\0/photos\0kind' })
    expect(result.current.collapsedKeys.size).toBe(0)

    rerender({ scope: 's1\0/\0kind' })
    expect([...result.current.collapsedKeys]).toEqual(['kind:document'])
  })

  it('空 scope（未分组）不记录折叠', () => {
    const { result } = renderHook(() => useGroupCollapse(''))

    act(() => result.current.toggleGroup('kind:document'))
    expect(result.current.collapsedKeys.size).toBe(0)
  })
})
