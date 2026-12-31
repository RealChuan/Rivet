export const TYPE_AHEAD_TIMEOUT_MS = 800

export interface TypeAheadModifiers {
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

/**
 * 键入跳转的命名匹配：从 startIndex 起按给定顺序的大小写不敏感前缀匹配，
 * 到末尾后回绕到 startIndex 之前；空查询或无条目返回 -1。
 */
export function findTypeAheadMatch(
  names: readonly string[],
  buffer: string,
  startIndex: number,
): number {
  const needle = buffer.trim().toLowerCase()
  if (needle === '' || names.length === 0) return -1

  const count = names.length
  const start = ((startIndex % count) + count) % count
  for (let offset = 0; offset < count; offset += 1) {
    const index = (start + offset) % count
    const name = names[index]
    if (name?.toLowerCase().startsWith(needle)) return index
  }
  return -1
}

/** 该按键是否进入键入跳转缓冲：单字符、无组合键；空格只在已有缓冲时算名称的一部分。 */
export function isTypeAheadChar(
  key: string,
  modifiers: TypeAheadModifiers,
  hasBuffer: boolean,
): boolean {
  if (modifiers.ctrlKey || modifiers.metaKey || modifiers.altKey) return false
  if (Array.from(key).length !== 1) return false
  return key !== ' ' || hasBuffer
}
