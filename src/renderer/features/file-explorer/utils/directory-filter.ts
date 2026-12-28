import type { FileKind } from '@shared/constants/index.js'

/** 当前目录的过滤条件：名称搜索与粗分类筛选，二者按 AND 叠加。 */
export interface DirectoryFilter {
  query: string
  kind: FileKind | undefined
}

export const EMPTY_DIRECTORY_FILTER: DirectoryFilter = { query: '', kind: undefined }
