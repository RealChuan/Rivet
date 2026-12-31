import { describe, expect, it } from 'vitest'
import {
  FILE_VIEW_LAYOUT,
  ICON_SIZE,
  ROW_DENSITY,
  type IconSize,
  type RowDensity,
} from '@shared/constants/index.js'
import {
  computeFileViewGeometry,
  navigationDelta,
  selectPathsInRows,
  type DragSelectRow,
} from './layout.js'

const details = (rowDensity: RowDensity = ROW_DENSITY.STANDARD, containerWidth = 800) => ({
  layout: FILE_VIEW_LAYOUT.DETAILS,
  rowDensity,
  iconSize: ICON_SIZE.MEDIUM,
  containerWidth,
})

const icons = (iconSize: IconSize = ICON_SIZE.MEDIUM, containerWidth = 800) => ({
  layout: FILE_VIEW_LAYOUT.ICONS,
  rowDensity: ROW_DENSITY.STANDARD,
  iconSize,
  containerWidth,
})

describe('computeFileViewGeometry', () => {
  it('详细信息恒为一列，默认行高 32', () => {
    expect(computeFileViewGeometry(details())).toEqual({ columns: 1, rowHeight: 32 })
  })

  it('详细信息按行密度取行高', () => {
    expect(computeFileViewGeometry(details(ROW_DENSITY.COMPACT)).rowHeight).toBe(28)
    expect(computeFileViewGeometry(details(ROW_DENSITY.STANDARD)).rowHeight).toBe(32)
    expect(computeFileViewGeometry(details(ROW_DENSITY.COMFORTABLE)).rowHeight).toBe(40)
  })

  it('图标布局按容器宽度与图标档位算列数', () => {
    expect(computeFileViewGeometry(icons())).toEqual({ columns: 6, rowHeight: 108 })
    expect(computeFileViewGeometry(icons(ICON_SIZE.SMALL))).toEqual({
      columns: 8,
      rowHeight: 88,
    })
    expect(computeFileViewGeometry(icons(ICON_SIZE.LARGE))).toEqual({
      columns: 4,
      rowHeight: 152,
    })
  })

  it('容器宽度不足一列时退化为 1 列', () => {
    expect(computeFileViewGeometry(icons(ICON_SIZE.MEDIUM, 0)).columns).toBe(1)
  })
})

describe('navigationDelta', () => {
  it('详细信息只响应上下键，图标布局上下按列步进、左右按 1 步进', () => {
    expect(navigationDelta('ArrowDown', { layout: FILE_VIEW_LAYOUT.DETAILS, columns: 1 })).toBe(1)
    expect(navigationDelta('ArrowLeft', { layout: FILE_VIEW_LAYOUT.DETAILS, columns: 1 })).toBe(0)
    expect(navigationDelta('ArrowDown', { layout: FILE_VIEW_LAYOUT.ICONS, columns: 6 })).toBe(6)
    expect(navigationDelta('ArrowUp', { layout: FILE_VIEW_LAYOUT.ICONS, columns: 6 })).toBe(-6)
    expect(navigationDelta('ArrowRight', { layout: FILE_VIEW_LAYOUT.ICONS, columns: 6 })).toBe(1)
  })
})

const gridRows = (
  columns: number,
  cellWidth: number,
  rowHeight: number,
  entryCount: number,
): DragSelectRow[] =>
  Array.from({ length: Math.ceil(entryCount / columns) }, (_, rowIndex) => ({
    top: rowIndex * rowHeight,
    height: rowHeight,
    cells: Array.from(
      { length: Math.min(columns, entryCount - rowIndex * columns) },
      (_, column) => ({
        path: `/f${rowIndex * columns + column}`,
        left: column * cellWidth,
        width: cellWidth,
      }),
    ),
  }))

describe('selectPathsInRows', () => {
  it('详细信息框选按行覆盖，列宽不影响结果', () => {
    const rows = gridRows(1, 800, 32, 10)
    expect(selectPathsInRows(rows, { x: 10, y: 10 }, { x: 900, y: 70 })).toEqual([
      '/f0',
      '/f1',
      '/f2',
    ])
  })

  it('图标布局框选按矩形与单元格相交计算', () => {
    const rows = gridRows(3, 200, 100, 6)
    expect(selectPathsInRows(rows, { x: 140, y: 10 }, { x: 500, y: 150 })).toEqual([
      '/f0',
      '/f1',
      '/f2',
      '/f3',
      '/f4',
      '/f5',
    ])
  })

  it('分组标题行没有单元格，不会被框选命中', () => {
    const rows: DragSelectRow[] = [
      { top: 0, height: 28, cells: [] },
      { top: 28, height: 32, cells: [{ path: '/f0', left: 0, width: 800 }] },
      { top: 60, height: 28, cells: [] },
      { top: 88, height: 32, cells: [{ path: '/f1', left: 0, width: 800 }] },
    ]
    expect(selectPathsInRows(rows, { x: 10, y: 5 }, { x: 100, y: 110 })).toEqual(['/f0', '/f1'])
    expect(selectPathsInRows(rows, { x: 10, y: 2 }, { x: 100, y: 20 })).toEqual([])
  })

  it('反向拖拽与越界被钳制', () => {
    const rows = gridRows(3, 132, 112, 5)
    expect(selectPathsInRows(rows, { x: 900, y: 900 }, { x: -50, y: -50 })).toEqual([
      '/f0',
      '/f1',
      '/f2',
      '/f3',
      '/f4',
    ])
  })

  it('空列表返回空数组', () => {
    expect(selectPathsInRows([], { x: 0, y: 0 }, { x: 100, y: 100 })).toEqual([])
  })
})
