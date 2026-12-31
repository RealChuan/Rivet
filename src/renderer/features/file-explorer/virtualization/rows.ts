import type { FileInfo } from '@shared/types/index.js'
import { FILE_VIEW_LAYOUT, type FileViewLayout } from '@shared/constants/index.js'
import type { FileGroupRange } from '../utils/file-group.js'
import { GROUP_HEADER_HEIGHT, type DragSelectRow } from './layout.js'

export interface FileRowEntry {
  file: FileInfo
  /** 该文件在分组后文件数组中的下标，与选择/键盘导航顺序一致 */
  index: number
}

export interface GroupRow {
  kind: 'group'
  key: string
  /** 对应分组桶的稳定 key，用于折叠状态。 */
  groupKey: string
  label: string
  /** 该组总条目数（折叠时仍显示）。 */
  count: number
  collapsed: boolean
  top: number
  height: number
}

export interface FilesRow {
  kind: 'files'
  key: string
  top: number
  height: number
  entries: FileRowEntry[]
}

export type FileViewRow = GroupRow | FilesRow

export interface BuildFileViewRowsOptions {
  files: readonly FileInfo[]
  groups: readonly FileGroupRange[]
  showGroupHeaders: boolean
  layout: FileViewLayout
  columns: number
  rowHeight: number
}

export interface FileViewRowsLayout {
  rows: FileViewRow[]
  totalHeight: number
}

/** 把分组后的文件列表展开成可虚拟化的显示行；组标题行高度固定，文件行按布局行高排列。 */
export function buildFileViewRows({
  files,
  groups,
  showGroupHeaders,
  layout,
  columns,
  rowHeight,
}: BuildFileViewRowsOptions): FileViewRowsLayout {
  const rows: FileViewRow[] = []
  const perRow = layout === FILE_VIEW_LAYOUT.ICONS ? Math.max(1, columns) : 1
  let top = 0

  for (const group of groups) {
    if (showGroupHeaders) {
      rows.push({
        kind: 'group',
        key: `group:${group.key}`,
        groupKey: group.key,
        label: group.label,
        count: group.totalCount ?? group.count,
        collapsed: group.collapsed === true,
        top,
        height: GROUP_HEADER_HEIGHT,
      })
      top += GROUP_HEADER_HEIGHT
    }

    for (let offset = 0; offset < group.count; offset += perRow) {
      const entries: FileRowEntry[] = []
      for (let column = 0; column < perRow && offset + column < group.count; column += 1) {
        const index = group.start + offset + column
        const file = files[index]
        if (file) entries.push({ file, index })
      }
      if (entries.length === 0) continue
      rows.push({
        kind: 'files',
        key: `row:${entries[0]?.file.absolutePath ?? top}`,
        top,
        height: rowHeight,
        entries,
      })
      top += rowHeight
    }
  }

  return { rows, totalHeight: top }
}

/** 供框选使用的行几何：组标题行为空，文件行按单元格展开。 */
export function toDragSelectRows(rows: readonly FileViewRow[], cellWidth: number): DragSelectRow[] {
  return rows.map((row) =>
    row.kind === 'group'
      ? { height: row.height, top: row.top, cells: [] }
      : {
          height: row.height,
          top: row.top,
          cells: row.entries.map((entry, column) => ({
            path: entry.file.absolutePath,
            left: column * cellWidth,
            width: cellWidth,
          })),
        },
  )
}
