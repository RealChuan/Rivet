import {
  FILE_VIEW_LAYOUT,
  type FileViewLayout,
  type IconSize,
  type RowDensity,
} from '@shared/constants/index.js'

/** 详细信息布局的行高（px），按行密度取值。 */
export const DETAILS_ROW_HEIGHT: Record<RowDensity, number> = {
  compact: 28,
  standard: 32,
  comfortable: 40,
}

/** 图标布局的单元尺寸（px，含单元两侧的留白），按图标大小档位取值。 */
export const ICON_CELL_SIZE: Record<IconSize, { width: number; height: number }> = {
  small: { width: 96, height: 88 },
  medium: { width: 120, height: 108 },
  large: { width: 168, height: 152 },
}

/** 图标单元横纵间距（px）：左右与上下同值，等于 FileIconsItem 两侧 m-1（4px）之和 */
export const ICON_CELL_GAP = 8

/** 分组显示时每组标题行的高度（px） */
export const GROUP_HEADER_HEIGHT = 28

export interface FileViewGeometryInput {
  layout: FileViewLayout
  rowDensity: RowDensity
  iconSize: IconSize
  containerWidth: number
}

export interface FileViewGeometry {
  columns: number
  rowHeight: number
}

/** 详细信息恒 1 列；图标布局按容器宽度与图标档位切列。两种布局共用行模型。 */
export function computeFileViewGeometry({
  layout,
  rowDensity,
  iconSize,
  containerWidth,
}: FileViewGeometryInput): FileViewGeometry {
  if (layout === FILE_VIEW_LAYOUT.ICONS) {
    const cell = ICON_CELL_SIZE[iconSize]
    return {
      columns: Math.max(1, Math.floor(containerWidth / cell.width)),
      rowHeight: cell.height,
    }
  }

  return {
    columns: 1,
    rowHeight: DETAILS_ROW_HEIGHT[rowDensity],
  }
}

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

/** 键盘导航步进：详细信息只响应上下键；图标布局上下按列步进、左右按 1 步进。 */
export function navigationDelta(
  key: ArrowKey,
  opts: { layout: FileViewLayout; columns: number },
): number {
  if (opts.layout === FILE_VIEW_LAYOUT.DETAILS) {
    if (key === 'ArrowUp') return -1
    if (key === 'ArrowDown') return 1
    return 0
  }

  switch (key) {
    case 'ArrowUp':
      return -opts.columns
    case 'ArrowDown':
      return opts.columns
    case 'ArrowLeft':
      return -1
    case 'ArrowRight':
      return 1
  }
}

export interface DragSelectCell {
  path: string
  left: number
  width: number
}

export interface DragSelectRow {
  top: number
  height: number
  cells: readonly DragSelectCell[]
}

/**
 * 框选命中：按拖拽矩形与行内单元格相交返回路径。
 * 组标题行与空隙没有单元格，不会命中。
 */
export function selectPathsInRows(
  rows: readonly DragSelectRow[],
  start: { x: number; y: number },
  end: { x: number; y: number },
): string[] {
  const left = Math.min(start.x, end.x)
  const right = Math.max(start.x, end.x)
  const top = Math.min(start.y, end.y)
  const bottom = Math.max(start.y, end.y)
  const paths: string[] = []

  for (const row of rows) {
    if (row.height <= 0 || row.top + row.height <= top || row.top >= bottom) continue
    for (const cell of row.cells) {
      if (cell.width <= 0 || cell.left + cell.width <= left || cell.left >= right) continue
      paths.push(cell.path)
    }
  }

  return paths
}
