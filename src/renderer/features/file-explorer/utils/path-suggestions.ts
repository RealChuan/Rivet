import type { FileInfo } from '@shared/types/index.js'
import { FILE_TYPE } from '@shared/constants/index.js'
import { getParentPath, joinPaths, pathBasename } from '@shared/utils/index.js'

export interface PathSuggestion {
  path: string
  name: string
  parent: string
}

export interface CachedDirectory {
  path: string
  files: readonly FileInfo[]
}

export interface BuildPathSuggestionsOptions {
  /**
   * 输入框草稿：null 表示刚进入编辑态、尚未修改（展示最近访问）；
   * 空串或空白也视为展示最近访问。
   */
  value: string | null
  currentPath: string
  recentPaths: readonly string[]
  bookmarkPaths: readonly string[]
  cachedDirectories: readonly CachedDirectory[]
  limit?: number
}

function displayNameOf(path: string): string {
  if (path === '/') return '/'
  return pathBasename(path) || path
}

function displayParentOf(path: string): string {
  return getParentPath(path)
}

function toSuggestion(path: string): PathSuggestion {
  return { path, name: displayNameOf(path), parent: displayParentOf(path) }
}

/**
 * 地址栏下拉候选：仅使用本地已知路径（历史、书签、已缓存的目录列表），不发远端请求。
 * - 空输入/初始态：按最近访问优先，再补书签；
 * - 已输入绝对路径：按前缀补全，优先较短的路径（更接近目标层级）。
 */
export function buildPathSuggestions({
  value,
  currentPath,
  recentPaths,
  bookmarkPaths,
  cachedDirectories,
  limit = 8,
}: BuildPathSuggestionsOptions): PathSuggestion[] {
  const trimmed = (value ?? '').trim()
  const excluded = new Set<string>([currentPath])
  const seen = new Set<string>()
  const ordered: string[] = []
  const push = (path: string) => {
    if (excluded.has(path) || seen.has(path)) return
    seen.add(path)
    ordered.push(path)
  }

  if (trimmed === '') {
    for (const path of recentPaths) push(path)
    for (const path of bookmarkPaths) push(path)
    return ordered.slice(0, limit).map(toSuggestion)
  }

  if (!trimmed.startsWith('/')) return []

  const needle = trimmed.toLowerCase()
  const childDirs: string[] = []
  for (const directory of cachedDirectories) {
    for (const file of directory.files) {
      if (file.type === FILE_TYPE.DIRECTORY) {
        childDirs.push(joinPaths(directory.path, file.name))
      }
    }
  }
  for (const path of childDirs) push(path)
  for (const path of bookmarkPaths) push(path)
  for (const path of recentPaths) push(path)

  const matches = ordered.filter(
    (path) => path.toLowerCase().startsWith(needle) && path !== trimmed,
  )
  matches.sort((a, b) => a.length - b.length || a.localeCompare(b))
  return matches.slice(0, limit).map(toSuggestion)
}
