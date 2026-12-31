import { describe, expect, it } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { FILE_VIEW_LAYOUT } from '@shared/constants/index.js'
import type { FileGroupRange } from '../utils/file-group.js'
import { GROUP_HEADER_HEIGHT } from './layout.js'
import { buildFileViewRows, toDragSelectRows } from './rows.js'

const files: FileInfo[] = ['a', 'b', 'c', 'd'].map((name) => ({
  name,
  type: 'file',
  size: 0,
  modifyTime: 0,
  absolutePath: `/${name}`,
  isHidden: false,
}))

describe('buildFileViewRows', () => {
  it('详细信息未分组时每个文件一行', () => {
    const groups: FileGroupRange[] = [{ key: 'all', label: '', start: 0, count: 3 }]
    const result = buildFileViewRows({
      files,
      groups,
      showGroupHeaders: false,
      layout: FILE_VIEW_LAYOUT.DETAILS,
      columns: 1,
      rowHeight: 32,
    })

    expect(result.totalHeight).toBe(96)
    expect(result.rows).toMatchObject([
      { kind: 'files', top: 0, height: 32, entries: [{ index: 0 }] },
      { kind: 'files', top: 32, height: 32, entries: [{ index: 1 }] },
      { kind: 'files', top: 64, height: 32, entries: [{ index: 2 }] },
    ])
  })

  it('详细信息分组时在每组前插入标题行', () => {
    const groups: FileGroupRange[] = [
      { key: 'A', label: 'A', start: 0, count: 2 },
      { key: 'B', label: 'B', start: 2, count: 1 },
    ]
    const result = buildFileViewRows({
      files,
      groups,
      showGroupHeaders: true,
      layout: FILE_VIEW_LAYOUT.DETAILS,
      columns: 1,
      rowHeight: 32,
    })

    expect(result.totalHeight).toBe(GROUP_HEADER_HEIGHT * 2 + 32 * 3)
    expect(result.rows.map((row) => [row.kind, row.top, row.height])).toEqual([
      ['group', 0, GROUP_HEADER_HEIGHT],
      ['files', 28, 32],
      ['files', 60, 32],
      ['group', 92, GROUP_HEADER_HEIGHT],
      ['files', 120, 32],
    ])
    expect(result.rows[3]).toMatchObject({ label: 'B' })
  })

  it('图标布局按列切分文件行并在组间重开一行', () => {
    const groups: FileGroupRange[] = [
      { key: 'A', label: 'A', start: 0, count: 3 },
      { key: 'B', label: 'B', start: 3, count: 1 },
    ]
    const result = buildFileViewRows({
      files,
      groups,
      showGroupHeaders: true,
      layout: FILE_VIEW_LAYOUT.ICONS,
      columns: 2,
      rowHeight: 108,
    })

    expect(result.totalHeight).toBe(GROUP_HEADER_HEIGHT * 2 + 108 * 3 + 0)
    expect(result.rows.map((row) => row.kind)).toEqual([
      'group',
      'files',
      'files',
      'group',
      'files',
    ])
    expect(result.rows[1]).toMatchObject({ entries: [{ index: 0 }, { index: 1 }] })
    expect(result.rows[2]).toMatchObject({ entries: [{ index: 2 }] })
    expect(result.rows[4]).toMatchObject({ entries: [{ index: 3 }] })
  })

  it('折叠分组只渲染标题行并保留总数', () => {
    const groups: FileGroupRange[] = [
      { key: 'A', label: 'A', start: 0, count: 0, totalCount: 2, collapsed: true },
    ]
    const result = buildFileViewRows({
      files: [],
      groups,
      showGroupHeaders: true,
      layout: FILE_VIEW_LAYOUT.DETAILS,
      columns: 1,
      rowHeight: 32,
    })

    expect(result.totalHeight).toBe(GROUP_HEADER_HEIGHT)
    expect(result.rows).toMatchObject([
      { kind: 'group', groupKey: 'A', label: 'A', count: 2, collapsed: true },
    ])
  })

  it('空分组返回空行', () => {
    expect(
      buildFileViewRows({
        files: [],
        groups: [],
        showGroupHeaders: true,
        layout: FILE_VIEW_LAYOUT.DETAILS,
        columns: 1,
        rowHeight: 32,
      }),
    ).toEqual({ rows: [], totalHeight: 0 })
  })
})

describe('toDragSelectRows', () => {
  it('组标题行没有单元格，文件行按列生成单元格', () => {
    const groups: FileGroupRange[] = [{ key: 'A', label: 'A', start: 0, count: 2 }]
    const { rows } = buildFileViewRows({
      files,
      groups,
      showGroupHeaders: true,
      layout: FILE_VIEW_LAYOUT.ICONS,
      columns: 2,
      rowHeight: 108,
    })

    const dragRows = toDragSelectRows(rows, 200)

    expect(dragRows[0]).toEqual({ top: 0, height: GROUP_HEADER_HEIGHT, cells: [] })
    expect(dragRows[1]).toEqual({
      top: GROUP_HEADER_HEIGHT,
      height: 108,
      cells: [
        { path: '/a', left: 0, width: 200 },
        { path: '/b', left: 200, width: 200 },
      ],
    })
  })
})
