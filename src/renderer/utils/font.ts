/** 转义 CSS 字符串并追加通用 sans-serif 回退，供 `--font-sans` 使用。 */
export function buildFontFamilyValue(family: string): string {
  const escaped = family.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return `"${escaped}", sans-serif`
}
