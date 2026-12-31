/** 目录级状态的复合 key：会话 + 当前目录 + 可选子作用域。 */
export function directoryScopeKey(sessionId: string, currentPath: string, suffix?: string): string {
  const base = `${sessionId}\u0000${currentPath}`
  return suffix === undefined ? base : `${base}\u0000${suffix}`
}
