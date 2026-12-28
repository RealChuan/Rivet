import logger from '../../../utils/logger.js'

export interface FontOption {
  /** CSS font-family 族名：写入设置并应用到界面 */
  family: string
  /** 列表展示名：优先字体的本地化全名（如 微软雅黑） */
  label: string
}

export const BUNDLED_FONTS: readonly FontOption[] = [
  { family: 'Geist Variable', label: 'Geist Variable' },
  { family: 'Geist Mono Variable', label: 'Geist Mono Variable' },
]

interface LocalFontData {
  family: string
  fullName: string
  style: string
}

declare global {
  interface Window {
    /** Chromium Local Font Access API，仅主窗口被放行 */
    queryLocalFonts?: () => Promise<LocalFontData[]>
  }
}

/** Local Font Access 的 family 是英文规范名，fullName 才带本地化名称（如 Microsoft YaHei → 微软雅黑）。 */
function displayNameOf(family: string, entries: LocalFontData[]): string {
  const regular = entries.find((entry) => entry.style === 'Regular') ?? entries[0]
  const fullName = regular?.fullName.trim()
  if (!fullName) return family
  return fullName
}

/** 内置字体置顶，随后是按展示名排序、去重的系统字体。 */
export async function listFontOptions(): Promise<FontOption[]> {
  const bundled = BUNDLED_FONTS.map((font) => ({ ...font }))
  if (typeof window.queryLocalFonts !== 'function') return bundled

  try {
    const fonts = await window.queryLocalFonts()
    const entriesByFamily = new Map<string, LocalFontData[]>()
    for (const font of fonts) {
      if (!font.family) continue
      const entries = entriesByFamily.get(font.family)
      if (entries) entries.push(font)
      else entriesByFamily.set(font.family, [font])
    }
    const bundledFamilies = new Set(BUNDLED_FONTS.map((font) => font.family))
    const system = [...entriesByFamily.entries()]
      .filter(([family]) => !bundledFamilies.has(family))
      .map(([family, entries]) => ({ family, label: displayNameOf(family, entries) }))
      .sort((a, b) => a.label.localeCompare(b.label))
    return [...bundled, ...system]
  } catch (error) {
    logger.catch(error, { action: 'list-local-fonts' })
    return bundled
  }
}
