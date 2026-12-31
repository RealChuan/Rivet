import { describe, expect, it } from 'vitest'
import { splitHighlight } from './highlight.js'

describe('splitHighlight', () => {
  it('空查询或无命中返回单段原文', () => {
    expect(splitHighlight('photos', '')).toEqual([{ text: 'photos', match: false }])
    expect(splitHighlight('photos', '  ')).toEqual([{ text: 'photos', match: false }])
    expect(splitHighlight('photos', 'zzz')).toEqual([{ text: 'photos', match: false }])
  })

  it('大小写不敏感并保留原文大小写', () => {
    expect(splitHighlight('Photos/PHOTO', 'pho')).toEqual([
      { text: 'Pho', match: true },
      { text: 'tos/', match: false },
      { text: 'PHO', match: true },
      { text: 'TO', match: false },
    ])
  })

  it('支持首尾、连续多处与正则特殊字符字面匹配', () => {
    expect(splitHighlight('a.a.a', '.')).toEqual([
      { text: 'a', match: false },
      { text: '.', match: true },
      { text: 'a', match: false },
      { text: '.', match: true },
      { text: 'a', match: false },
    ])
    expect(splitHighlight('ab', 'ab')).toEqual([{ text: 'ab', match: true }])
  })
})
