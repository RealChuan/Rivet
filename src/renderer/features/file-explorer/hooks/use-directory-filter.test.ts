import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { FILE_KIND } from '@shared/constants/index.js'
import { clearDirectoryFilterMemory, useDirectoryFilter } from './use-directory-filter.js'

beforeEach(() => {
  clearDirectoryFilterMemory()
})

describe('useDirectoryFilter', () => {
  it('starts empty and updates query and kind independently', () => {
    const { result } = renderHook(() => useDirectoryFilter('s1\0/'))
    expect(result.current.filter).toEqual({ query: '', kind: undefined })

    act(() => {
      result.current.setQuery('logo')
    })
    expect(result.current.filter).toEqual({ query: 'logo', kind: undefined })

    act(() => {
      result.current.setKind(FILE_KIND.IMAGE)
    })
    expect(result.current.filter).toEqual({ query: 'logo', kind: FILE_KIND.IMAGE })
  })

  it('remembers filters per scope and restores them when returning', () => {
    const { result, rerender } = renderHook(({ scopeKey }) => useDirectoryFilter(scopeKey), {
      initialProps: { scopeKey: 's1\0/' },
    })

    act(() => {
      result.current.setQuery('logo')
      result.current.setKind(FILE_KIND.IMAGE)
    })
    expect(result.current.filter).toEqual({ query: 'logo', kind: FILE_KIND.IMAGE })

    rerender({ scopeKey: 's1\0/photos' })
    expect(result.current.filter).toEqual({ query: '', kind: undefined })

    rerender({ scopeKey: 's1\0/' })
    expect(result.current.filter).toEqual({ query: 'logo', kind: FILE_KIND.IMAGE })
  })
})
