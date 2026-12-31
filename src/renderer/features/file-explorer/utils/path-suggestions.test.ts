import { describe, expect, it } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { buildPathSuggestions } from './path-suggestions.js'

const dir = (path: string): FileInfo => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  type: 'directory',
  size: 0,
  modifyTime: 0,
  absolutePath: path,
  isHidden: false,
})

const file = (path: string): FileInfo => ({ ...dir(path), type: 'file' })

const base = {
  currentPath: '/current',
  recentPaths: ['/recent/a', '/current', '/recent/a', '/'],
  bookmarkPaths: ['/books/docs', '/recent/a'],
  cachedDirectories: [
    {
      path: '/current',
      files: [dir('/current/alpha'), file('/current/readme.md'), dir('/current/beta')],
    },
  ],
}

describe('buildPathSuggestions', () => {
  it('未输入或空串时按最近访问优先并补充书签，去重且排除当前目录', () => {
    const recent = buildPathSuggestions({ ...base, value: null })
    expect(recent.map((item) => item.path)).toEqual(['/recent/a', '/', '/books/docs'])
    expect(recent[0]).toEqual({ path: '/recent/a', name: 'a', parent: '/recent' })

    expect(buildPathSuggestions({ ...base, value: '  ' }).map((item) => item.path)).toEqual(
      recent.map((item) => item.path),
    )
  })

  it('输入绝对路径前缀时补全已缓存目录、书签与历史，短路径优先且排除当前目录自身', () => {
    const result = buildPathSuggestions({ ...base, value: '/current' })
    expect(result.map((item) => item.path)).toEqual(['/current/beta', '/current/alpha'])

    const all = buildPathSuggestions({ ...base, value: '/' })
    expect(all.some((item) => item.path === '/current')).toBe(false)
    expect(all.map((item) => item.path)).toContain('/books/docs')
    expect(all).toHaveLength(4)
  })

  it('相对路径或没有匹配时返回空数组，并遵守数量上限', () => {
    expect(buildPathSuggestions({ ...base, value: 'relative' })).toEqual([])
    expect(buildPathSuggestions({ ...base, value: '/missing' })).toEqual([])
    expect(buildPathSuggestions({ ...base, value: '/', limit: 2 })).toHaveLength(2)
  })
})
