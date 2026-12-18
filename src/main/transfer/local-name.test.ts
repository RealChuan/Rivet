import { describe, expect, it } from 'vitest'
import { ERROR_CODE } from '@shared/constants/index.js'
import { assertSafeLocalFileName, isPathInsideDirectory } from './local-name.js'

describe('assertSafeLocalFileName', () => {
  it('允许正常文件名', () => {
    expect(assertSafeLocalFileName('a.txt', 'linux')).toBe('a.txt')
    expect(assertSafeLocalFileName('report 2026-01.pdf', 'win32')).toBe('report 2026-01.pdf')
  })

  it.each(['', '.', '..', 'a/b.txt', 'a\\b.txt', 'bad\0name', 'line\nbreak'])(
    '拒绝危险名称 %j',
    (name) => {
      expect(() => assertSafeLocalFileName(name, 'linux')).toThrowError(
        expect.objectContaining({ code: ERROR_CODE.PATH_ERROR }),
      )
    },
  )

  it('Windows 下拒绝非法字符、保留名与尾随点/空格', () => {
    for (const name of ['a:b', 'a?b', 'a*b', 'CON', 'com1.txt', 'trail.', 'trail ']) {
      expect(() => assertSafeLocalFileName(name, 'win32')).toThrowError(
        expect.objectContaining({ code: ERROR_CODE.PATH_ERROR }),
      )
    }
    expect(assertSafeLocalFileName('a:b', 'linux')).toBe('a:b')
    expect(assertSafeLocalFileName('CON', 'linux')).toBe('CON')
  })
})

describe('isPathInsideDirectory', () => {
  it('只接受目录内部的路径', () => {
    expect(isPathInsideDirectory('/downloads', '/downloads/a.txt')).toBe(true)
    expect(isPathInsideDirectory('/downloads', '/downloads/sub/a.txt')).toBe(true)
    expect(isPathInsideDirectory('/downloads', '/downloads')).toBe(false)
    expect(isPathInsideDirectory('/downloads', '/downloads-evil/a.txt')).toBe(false)
    expect(isPathInsideDirectory('/downloads', '/other/a.txt')).toBe(false)
  })
})
