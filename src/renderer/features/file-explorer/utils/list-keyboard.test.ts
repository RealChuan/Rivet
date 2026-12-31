import { describe, expect, it } from 'vitest'
import { findTypeAheadMatch, isTypeAheadChar } from './list-keyboard.js'

const names = ['alpha', 'Beta', 'beta-alt', 'gamma', '中文文件']

describe('findTypeAheadMatch', () => {
  it('从起始位置向后匹配，大小写不敏感', () => {
    expect(findTypeAheadMatch(names, 'be', 0)).toBe(1)
    expect(findTypeAheadMatch(names, 'BETA', 2)).toBe(2)
  })

  it('到末尾后回绕到起始之前', () => {
    expect(findTypeAheadMatch(names, 'alpha', 2)).toBe(0)
    expect(findTypeAheadMatch(names, 'gamma', 4)).toBe(3)
  })

  it('无匹配、空查询或空列表返回 -1', () => {
    expect(findTypeAheadMatch(names, 'zzz', 0)).toBe(-1)
    expect(findTypeAheadMatch(names, '   ', 0)).toBe(-1)
    expect(findTypeAheadMatch([], 'a', 0)).toBe(-1)
  })

  it('支持中文与负起始位置归一', () => {
    expect(findTypeAheadMatch(names, '中', 0)).toBe(4)
    expect(findTypeAheadMatch(names, 'alpha', -1)).toBe(0)
  })
})

describe('isTypeAheadChar', () => {
  const noMods = { ctrlKey: false, metaKey: false, altKey: false }

  it('普通单字符进入缓冲，空格仅在已有缓冲时进入', () => {
    expect(isTypeAheadChar('a', noMods, false)).toBe(true)
    expect(isTypeAheadChar(' ', noMods, false)).toBe(false)
    expect(isTypeAheadChar(' ', noMods, true)).toBe(true)
  })

  it('组合键与多字符键不进入缓冲', () => {
    expect(isTypeAheadChar('a', { ...noMods, ctrlKey: true }, false)).toBe(false)
    expect(isTypeAheadChar('a', { ...noMods, metaKey: true }, false)).toBe(false)
    expect(isTypeAheadChar('a', { ...noMods, altKey: true }, false)).toBe(false)
    expect(isTypeAheadChar('Enter', noMods, false)).toBe(false)
    expect(isTypeAheadChar('Process', noMods, false)).toBe(false)
  })
})
