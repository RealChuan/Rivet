import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUNDLED_FONTS, listFontOptions } from './font-list.js'

vi.mock('../../../utils/logger.js', () => ({
  default: { catch: vi.fn() },
}))

describe('listFontOptions', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns bundled fonts first followed by sorted unique system families', async () => {
    vi.stubGlobal(
      'queryLocalFonts',
      vi.fn(() =>
        Promise.resolve([
          { family: 'SimSun', fullName: 'SimSun', style: 'Regular' },
          { family: 'Arial', fullName: 'Arial', style: 'Regular' },
          { family: 'SimSun', fullName: 'SimSun Bold', style: 'Bold' },
          { family: 'Geist Variable', fullName: 'Geist Variable', style: 'Regular' },
          { family: '', fullName: '', style: 'Regular' },
          { family: 'Microsoft YaHei', fullName: 'Microsoft YaHei', style: 'Regular' },
        ]),
      ),
    )

    await expect(listFontOptions()).resolves.toEqual([
      ...BUNDLED_FONTS,
      { family: 'Arial', label: 'Arial' },
      { family: 'Microsoft YaHei', label: 'Microsoft YaHei' },
      { family: 'SimSun', label: 'SimSun' },
    ])
  })

  it('uses the localized full name of the regular face as label', async () => {
    vi.stubGlobal(
      'queryLocalFonts',
      vi.fn(() =>
        Promise.resolve([
          { family: 'Microsoft YaHei', fullName: '微软雅黑 Light', style: 'Light' },
          { family: 'Microsoft YaHei', fullName: '微软雅黑', style: 'Regular' },
          { family: 'SimSun', fullName: '宋体', style: 'Regular' },
        ]),
      ),
    )

    const options = await listFontOptions()

    expect(options).toContainEqual({ family: 'Microsoft YaHei', label: '微软雅黑' })
    expect(options).toContainEqual({ family: 'SimSun', label: '宋体' })
  })

  it('falls back to bundled fonts when the API is unavailable', async () => {
    vi.stubGlobal('queryLocalFonts', undefined)

    await expect(listFontOptions()).resolves.toEqual([...BUNDLED_FONTS])
  })

  it('falls back to bundled fonts when the API rejects', async () => {
    vi.stubGlobal(
      'queryLocalFonts',
      vi.fn(() => Promise.reject(new Error('permission denied'))),
    )

    await expect(listFontOptions()).resolves.toEqual([...BUNDLED_FONTS])
  })
})
