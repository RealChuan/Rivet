import { describe, expect, it } from 'vitest'
import { buildFontFamilyValue } from './font.js'

describe('buildFontFamilyValue', () => {
  it('quotes the family name and appends sans-serif', () => {
    expect(buildFontFamilyValue('Microsoft YaHei')).toBe('"Microsoft YaHei", sans-serif')
  })

  it('escapes quotes and backslashes', () => {
    expect(buildFontFamilyValue('A"B\\C')).toBe('"A\\"B\\\\C", sans-serif')
  })
})
