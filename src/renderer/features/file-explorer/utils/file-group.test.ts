import { describe, expect, it } from 'vitest'
import {
  FILE_KIND,
  FOLDER_ORDER,
  GROUP_BY,
  SORT_FIELD,
  SORT_ORDER,
} from '@shared/constants/index.js'
import { fileOf } from '../test-utils/fixtures.js'
import {
  applyGroupCollapse,
  groupFiles,
  resolveGroupField,
  type FileGroupingLabels,
  type FileGroupingOptions,
} from './file-group.js'

// 2026-06-17 is a Wednesday, so the week starts on Monday 2026-06-15.
const NOW = new Date(2026, 5, 17, 12, 0, 0).getTime()

const labels: FileGroupingLabels = {
  kind: (kind) => (kind === FILE_KIND.DIRECTORY ? 'Folders' : `kind:${kind}`),
  other: 'Other',
  unknownDate: 'Unknown',
  today: 'Today',
  yesterday: 'Yesterday',
  thisWeek: 'Earlier this week',
  lastWeek: 'Last week',
  thisMonth: 'Earlier this month',
  lastMonth: 'Last month',
  thisYear: 'Earlier this year',
  future: 'In the future',
  year: (year) => String(year),
  sizeEmpty: 'Empty',
  sizeTiny: 'Tiny',
  sizeSmall: 'Small',
  sizeMedium: 'Medium',
  sizeLarge: 'Large',
  sizeHuge: 'Huge',
  sizeGigantic: 'Gigantic',
}

const options = (overrides: Partial<FileGroupingOptions> = {}): FileGroupingOptions => ({
  groupField: SORT_FIELD.NAME,
  sortOrder: SORT_ORDER.ASC,
  folderOrder: FOLDER_ORDER.MIXED,
  now: NOW,
  labels,
  ...overrides,
})

describe('groupFiles', () => {
  it('不分组时保持原顺序并返回单一区间', () => {
    const files = [fileOf({ name: 'b' }), fileOf({ name: 'a' })]

    const result = groupFiles(files, options({ groupField: null }))

    expect(result.files.map((file) => file.name)).toEqual(['b', 'a'])
    expect(result.groups).toEqual([{ key: 'all', label: '', start: 0, count: 2 }])
  })

  it('名称按 0–9、A–Z 与首字母分桶，汉字按拼音首字母，其余归入其他', () => {
    const files = [
      fileOf({ name: '7up' }),
      fileOf({ name: 'apple.txt' }),
      fileOf({ name: 'Ａpple.txt' }),
      fileOf({ name: '报告.txt' }),
      fileOf({ name: 'az-dir', type: 'directory' }),
      fileOf({ name: '_notes' }),
    ]

    const result = groupFiles(files, options({ groupField: SORT_FIELD.NAME }))

    expect(result.groups.map((group) => group.label)).toEqual(['0–9', 'A', 'B', 'Other'])
    expect(result.groups[1]).toMatchObject({ key: 'name:A', count: 3 })
    expect(result.groups[2]).toMatchObject({ key: 'name:B', count: 1 })
    expect(result.files.map((file) => file.name)).toEqual([
      '7up',
      'apple.txt',
      'Ａpple.txt',
      'az-dir',
      '报告.txt',
      '_notes',
    ])
  })

  it('按类型分组时文件夹自成一组', () => {
    const files = [
      fileOf({ name: 'photo.png' }),
      fileOf({ name: 'docs', type: 'directory' }),
      fileOf({ name: 'note.txt' }),
      fileOf({ name: 'bundle.zip' }),
    ]

    const result = groupFiles(files, options({ groupField: SORT_FIELD.KIND }))

    expect(result.groups.map((group) => group.label)).toEqual([
      'kind:image',
      'Folders',
      'kind:document',
      'kind:archive',
    ])
  })

  it('按大小分组使用 Windows 区间，文件夹单独成组不参与大小分桶', () => {
    const files = [
      fileOf({ name: 'empty.txt', size: 0 }),
      fileOf({ name: 'tiny.txt', size: 10 }),
      fileOf({ name: 'small.txt', size: 64 * 1024 }),
      fileOf({ name: 'medium.bin', size: 5 * 1024 * 1024 }),
      fileOf({ name: 'large.bin', size: 200 * 1024 * 1024 }),
      fileOf({ name: 'huge.bin', size: 2 * 1024 * 1024 * 1024 }),
      fileOf({ name: 'gigantic.bin', size: 5 * 1024 * 1024 * 1024 }),
      fileOf({ name: 'docs', type: 'directory', size: 0 }),
    ]

    const result = groupFiles(files, options({ groupField: SORT_FIELD.SIZE }))

    expect(result.groups.map((group) => group.label)).toEqual([
      'Empty',
      'Tiny',
      'Small',
      'Medium',
      'Large',
      'Huge',
      'Gigantic',
      'Folders',
    ])
    const folderGroup = result.groups.at(-1)
    expect(folderGroup).toMatchObject({ count: 1, label: 'Folders' })
    expect(result.files[folderGroup?.start ?? 0]?.name).toBe('docs')
  })

  it('按修改时间分组使用相对日期区间，文件夹随日期归组', () => {
    const date = (month: number, day: number, year = 2026) =>
      new Date(year, month, day, 9).getTime()
    const files = [
      fileOf({ name: 'today.txt', modifyTime: date(5, 17) }),
      fileOf({ name: 'yesterday.txt', modifyTime: date(5, 16) }),
      fileOf({ name: 'week.txt', modifyTime: date(5, 15) }),
      fileOf({ name: 'last-week.txt', modifyTime: date(5, 11) }),
      fileOf({ name: 'month.txt', modifyTime: date(5, 5) }),
      fileOf({ name: 'last-month.txt', modifyTime: date(4, 20) }),
      fileOf({ name: 'this-year.txt', modifyTime: date(0, 10) }),
      fileOf({ name: 'last-year.txt', modifyTime: date(2, 10, 2025) }),
      fileOf({ name: 'future.txt', modifyTime: date(5, 18) }),
      fileOf({ name: 'unknown.txt', modifyTime: 0 }),
      fileOf({ name: 'today-dir', type: 'directory', modifyTime: date(5, 17) }),
    ]

    const result = groupFiles(files, options({ groupField: SORT_FIELD.MODIFY_TIME }))

    expect(result.groups.map((group) => group.label)).toEqual([
      'Today',
      'Yesterday',
      'Earlier this week',
      'Last week',
      'Earlier this month',
      'Last month',
      'Earlier this year',
      '2025',
      'In the future',
      'Unknown',
    ])
    expect(result.groups[0]?.count).toBe(2)
  })

  it('权限与所有者有真实值，文件夹与文件一起进入对应分组', () => {
    const files = [
      fileOf({ name: 'docs', type: 'directory', permissions: 'rw-r--r--', owner: 'alice' }),
      fileOf({ name: 'a', permissions: 'rw-r--r--', owner: 'alice' }),
      fileOf({ name: 'b', permissions: 'rw-r--r--', owner: 'bob' }),
      fileOf({ name: 'c' }),
    ]

    const byPermissions = groupFiles(files, options({ groupField: SORT_FIELD.PERMISSIONS }))
    expect(byPermissions.groups.map((group) => group.label)).toEqual(['rw-r--r--', '—'])
    expect(byPermissions.groups[0]?.count).toBe(3)

    const byOwner = groupFiles(files, options({ groupField: SORT_FIELD.OWNER }))
    expect(byOwner.groups.map((group) => group.label)).toEqual(['alice', 'bob', '—'])
    expect(byOwner.groups[0]?.count).toBe(2)
  })

  it('文件夹位置只在可合并的组内生效，不改变分组顺序', () => {
    const files = [
      fileOf({ name: 'aa.txt' }),
      fileOf({ name: 'az-dir', type: 'directory' }),
      fileOf({ name: 'bb.txt' }),
    ]

    const mixed = groupFiles(files, options({ folderOrder: FOLDER_ORDER.MIXED }))
    expect(mixed.groups.map((group) => group.label)).toEqual(['A', 'B'])
    expect(mixed.files.map((file) => file.name)).toEqual(['aa.txt', 'az-dir', 'bb.txt'])

    const alwaysFirst = groupFiles(files, options({ folderOrder: FOLDER_ORDER.ALWAYS_FIRST }))
    expect(alwaysFirst.groups.map((group) => group.label)).toEqual(['A', 'B'])
    expect(alwaysFirst.files.map((file) => file.name)).toEqual(['az-dir', 'aa.txt', 'bb.txt'])

    const followDesc = groupFiles(
      files,
      options({ folderOrder: FOLDER_ORDER.FOLLOW, sortOrder: SORT_ORDER.DESC }),
    )
    expect(followDesc.files.map((file) => file.name)).toEqual(['aa.txt', 'az-dir', 'bb.txt'])
  })

  it('空输入返回空结果', () => {
    expect(groupFiles([], options())).toEqual({ files: [], groups: [] })
  })

  it('分组字段与排序字段无关：按类型分组时使用给定的 groupField', () => {
    const files = [fileOf({ name: 'a.txt' }), fileOf({ name: 'b.png' }), fileOf({ name: 'c.zip' })]
    const result = groupFiles(files, options({ groupField: SORT_FIELD.KIND }))
    expect(result.groups.map((group) => group.label)).toEqual([
      'kind:document',
      'kind:image',
      'kind:archive',
    ])
  })

  it('折叠指定组时移除其条目并保留总数与折叠标记', () => {
    const files = [fileOf({ name: 'a.txt' }), fileOf({ name: 'b.txt' }), fileOf({ name: 'c.png' })]
    const grouped = groupFiles(files, options({ groupField: SORT_FIELD.KIND }))
    const collapsed = applyGroupCollapse(grouped, new Set(['kind:document']))

    expect(collapsed.files.map((file) => file.name)).toEqual(['c.png'])
    expect(collapsed.groups[0]).toMatchObject({
      key: 'kind:document',
      start: 0,
      count: 0,
      totalCount: 2,
      collapsed: true,
    })
    expect(collapsed.groups[1]).toMatchObject({
      key: 'kind:image',
      start: 0,
      count: 1,
      totalCount: 1,
      collapsed: false,
    })
  })
})

describe('resolveGroupField', () => {
  it('none 不分组，sort 跟随排序字段，显式字段独立解析', () => {
    expect(resolveGroupField(GROUP_BY.NONE, SORT_FIELD.NAME, false)).toBeNull()
    expect(resolveGroupField(GROUP_BY.SORT, SORT_FIELD.SIZE, true)).toBe(SORT_FIELD.SIZE)
    expect(resolveGroupField(SORT_FIELD.KIND, SORT_FIELD.NAME, false)).toBe(SORT_FIELD.KIND)
  })

  it('非 SFTP 下权限/所有者分组回退为名称', () => {
    expect(resolveGroupField(SORT_FIELD.PERMISSIONS, SORT_FIELD.NAME, false)).toBe(SORT_FIELD.NAME)
    expect(resolveGroupField(SORT_FIELD.OWNER, SORT_FIELD.NAME, false)).toBe(SORT_FIELD.NAME)
    expect(resolveGroupField(SORT_FIELD.PERMISSIONS, SORT_FIELD.NAME, true)).toBe(
      SORT_FIELD.PERMISSIONS,
    )
  })
})
