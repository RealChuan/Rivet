import type { FileInfo } from '@shared/types/index.js'
import {
  FILE_KIND_ORDER,
  FILE_TYPE,
  FOLDER_ORDER,
  SORT_FIELD,
  SORT_ORDER,
  type FileExplorerSortField,
  type FileKind,
  type FolderOrder,
  type SortOrderWithDirection,
} from '@shared/constants/index.js'
import { fileKindOf } from '@shared/utils/index.js'

const FILE_KIND_RANK = new Map<FileKind, number>(
  FILE_KIND_ORDER.map((kind, index) => [kind, index]),
)

export interface FileSortOptions {
  sortBy: FileExplorerSortField
  sortOrder: SortOrderWithDirection
  folderOrder: FolderOrder
}

/** 权限、所有者只对 SFTP 有意义；其余协议回退到名称排序。 */
export function resolveSortField(
  sortBy: FileExplorerSortField,
  isSftp: boolean,
): FileExplorerSortField {
  if (isSftp) return sortBy
  return sortBy === SORT_FIELD.PERMISSIONS || sortBy === SORT_FIELD.OWNER ? SORT_FIELD.NAME : sortBy
}

function compareByField(a: FileInfo, b: FileInfo, sortBy: FileExplorerSortField): number {
  switch (sortBy) {
    case SORT_FIELD.NAME:
      return a.name.localeCompare(b.name)
    case SORT_FIELD.PERMISSIONS:
      return (a.permissions ?? '').localeCompare(b.permissions ?? '')
    case SORT_FIELD.OWNER:
      return (a.owner ?? '').localeCompare(b.owner ?? '')
    case SORT_FIELD.KIND: {
      const aRank = FILE_KIND_RANK.get(fileKindOf(a)) ?? FILE_KIND_ORDER.length
      const bRank = FILE_KIND_RANK.get(fileKindOf(b)) ?? FILE_KIND_ORDER.length
      return aRank - bRank
    }
    case SORT_FIELD.SIZE:
      return (a.size ?? 0) - (b.size ?? 0)
    case SORT_FIELD.MODIFY_TIME:
      return (a.modifyTime ?? 0) - (b.modifyTime ?? 0)
  }
}

export function sortFiles(files: readonly FileInfo[], options: FileSortOptions): FileInfo[] {
  const { sortBy, sortOrder, folderOrder } = options
  const direction = sortOrder === SORT_ORDER.DESC ? -1 : 1

  return [...files].sort((a, b) => {
    if (folderOrder !== FOLDER_ORDER.MIXED && a.type !== b.type) {
      const folderFirst = a.type === FILE_TYPE.DIRECTORY ? -1 : 1
      if (folderOrder === FOLDER_ORDER.ALWAYS_FIRST) return folderFirst
      // 跟随排序：升序文件夹在前，降序文件夹在后。
      return folderFirst * direction
    }
    return compareByField(a, b, sortBy) * direction
  })
}
