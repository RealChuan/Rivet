export interface HighlightSegment {
  text: string
  match: boolean
}

/**
 * 把文本按查询词切片：大小写不敏感、按字面匹配全部非重叠出现。
 * 空查询或无命中返回单段原文，供调用方走最简渲染。
 */
export function splitHighlight(text: string, query: string): HighlightSegment[] {
  const needle = query.trim()
  if (needle === '' || text === '') return [{ text, match: false }]

  const lowerText = text.toLowerCase()
  const lowerNeedle = needle.toLowerCase()
  const segments: HighlightSegment[] = []
  let cursor = 0

  while (cursor < text.length) {
    const index = lowerText.indexOf(lowerNeedle, cursor)
    if (index === -1) {
      segments.push({ text: text.slice(cursor), match: false })
      break
    }
    if (index > cursor) {
      segments.push({ text: text.slice(cursor, index), match: false })
    }
    segments.push({ text: text.slice(index, index + needle.length), match: true })
    cursor = index + needle.length
  }

  return segments.length > 0 ? segments : [{ text, match: false }]
}
