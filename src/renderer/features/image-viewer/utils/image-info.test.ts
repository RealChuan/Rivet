import { describe, expect, it } from 'vitest'
import { formatAspectRatio, formatColorSpace, formatMegapixels } from './image-info.js'

describe('image info formatting', () => {
  it('formats simple aspect ratios and falls back to decimals for large terms', () => {
    expect(formatAspectRatio(1920, 1080)).toBe('16:9')
    expect(formatAspectRatio(1200, 800)).toBe('3:2')
    expect(formatAspectRatio(1919, 1080)).toBe('1.78:1')
    expect(formatAspectRatio(0, 1080)).toBeUndefined()
    expect(formatAspectRatio(Number.NaN, 1080)).toBeUndefined()
  })

  it('formats megapixels with one decimal place', () => {
    expect(formatMegapixels(1920, 1080)).toBe('2.1 MP')
    expect(formatMegapixels(1200, 800)).toBe('1.0 MP')
    expect(formatMegapixels(-1, 100)).toBeUndefined()
  })

  it('maps common decoder color spaces to display names', () => {
    expect(formatColorSpace({ primaries: 'bt709', transfer: 'iec61966-2-1' })).toBe('sRGB')
    expect(formatColorSpace({ primaries: 'bt709', transfer: 'bt709' })).toBe('BT.709')
    expect(formatColorSpace({ primaries: 'bt2020', transfer: 'pq' })).toBe('BT.2020 PQ')
    expect(formatColorSpace({ primaries: 'bt2020', transfer: 'hlg' })).toBe('BT.2020 HLG')
    expect(formatColorSpace({ primaries: 'smpte432', transfer: 'iec61966-2-1' })).toBe('Display P3')
    expect(formatColorSpace({ primaries: 'bt470bg', transfer: 'smpte170m' })).toBe(
      'bt470bg / smpte170m',
    )
    expect(formatColorSpace(null)).toBeUndefined()
    expect(formatColorSpace({ primaries: null, transfer: null })).toBeUndefined()
  })
})
