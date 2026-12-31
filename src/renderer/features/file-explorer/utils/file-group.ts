import type { FileInfo } from '@shared/types/index.js'
import {
  FILE_KIND,
  FILE_TYPE,
  FOLDER_ORDER,
  GROUP_BY,
  SORT_FIELD,
  SORT_ORDER,
  type FileExplorerSortField,
  type FileGroupBy,
  type FileKind,
  type FolderOrder,
  type SortOrderWithDirection,
} from '@shared/constants/index.js'
import { fileKindOf } from '@shared/utils/index.js'
import { resolveSortField } from './file-sort.js'

/** 把分组偏好解析为实际分组字段：none→null；sort→当前排序字段；权限/属主对非 SFTP 回退名称。 */
export function resolveGroupField(
  groupBy: FileGroupBy,
  sortBy: FileExplorerSortField,
  isSftp: boolean,
): FileExplorerSortField | null {
  if (groupBy === GROUP_BY.NONE) return null
  if (groupBy === GROUP_BY.SORT) return resolveSortField(sortBy, isSftp)
  return resolveSortField(groupBy, isSftp)
}

/** 分组标题文案。分组规则参考 Arke：大小与日期使用固定区间，名称按首字母分桶。 */
export interface FileGroupingLabels {
  kind: (kind: FileKind) => string
  other: string
  unknownDate: string
  today: string
  yesterday: string
  thisWeek: string
  lastWeek: string
  thisMonth: string
  lastMonth: string
  thisYear: string
  future: string
  year: (year: number) => string
  sizeEmpty: string
  sizeTiny: string
  sizeSmall: string
  sizeMedium: string
  sizeLarge: string
  sizeHuge: string
  sizeGigantic: string
}

export interface FileGroupingOptions {
  /** 实际分组字段；null 表示不分组。与排序字段无关。 */
  groupField: FileExplorerSortField | null
  sortOrder: SortOrderWithDirection
  folderOrder: FolderOrder
  /** 计时基准，用于日期相对分组；由调用方传入固定值以便测试 */
  now: number
  labels: FileGroupingLabels
}

export interface FileGroupRange {
  key: string
  label: string
  /** 该组在分组后文件数组中的起始下标 */
  start: number
  /** 该组当前可见的条目数；折叠时为 0 */
  count: number
  /** 该组总条目数（折叠时仍用于标题计数）；缺省视为 count */
  totalCount?: number
  /** 是否折叠（由 applyGroupCollapse 写入） */
  collapsed?: boolean
}

export interface FileGroupingResult {
  files: FileInfo[]
  groups: FileGroupRange[]
}

interface GroupBucket {
  key: string
  label: string
}

const KB = 1024
const MB = 1024 * KB
const GB = 1024 * MB

const DAY_MS = 86_400_000

/** Arke 的 Windows 大小分组区间：0、<16 KB、<1 MB、<128 MB、<1 GB、<4 GB、其余。 */
function sizeBucket(size: number, labels: FileGroupingLabels): GroupBucket {
  if (!Number.isFinite(size) || size <= 0) return { key: 'size:0', label: labels.sizeEmpty }
  if (size < 16 * KB) return { key: 'size:1', label: labels.sizeTiny }
  if (size < MB) return { key: 'size:2', label: labels.sizeSmall }
  if (size < 128 * MB) return { key: 'size:3', label: labels.sizeMedium }
  if (size < GB) return { key: 'size:4', label: labels.sizeLarge }
  if (size < 4 * GB) return { key: 'size:5', label: labels.sizeHuge }
  return { key: 'size:6', label: labels.sizeGigantic }
}

function localDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS)
}

/** Arke 的日期分组：未知、今天、昨天、本周、上周、本月、上月、今年、往年与未来。 */
function dateBucket(modifyTime: number, now: number, labels: FileGroupingLabels): GroupBucket {
  if (!Number.isFinite(modifyTime) || modifyTime <= 0) {
    return { key: 'date:unknown', label: labels.unknownDate }
  }
  const date = new Date(modifyTime)
  const nowDate = new Date(now)
  if (Number.isNaN(date.getTime()) || Number.isNaN(nowDate.getTime())) {
    return { key: 'date:unknown', label: labels.unknownDate }
  }

  const day = localDayNumber(date)
  const today = localDayNumber(nowDate)
  const weekStart = today - ((((today + 3) % 7) + 7) % 7)
  const year = date.getFullYear()
  const month = date.getMonth()
  const nowYear = nowDate.getFullYear()
  const nowMonth = nowDate.getMonth()

  if (day > today) return { key: 'date:future', label: labels.future }
  if (day === today) return { key: 'date:today', label: labels.today }
  if (day === today - 1) return { key: 'date:yesterday', label: labels.yesterday }
  if (day >= weekStart) return { key: 'date:this-week', label: labels.thisWeek }
  if (day >= weekStart - 7) return { key: 'date:last-week', label: labels.lastWeek }
  if (year === nowYear && month === nowMonth) {
    return { key: 'date:this-month', label: labels.thisMonth }
  }
  if (year * 12 + month === nowYear * 12 + nowMonth - 1) {
    return { key: 'date:last-month', label: labels.lastMonth }
  }
  if (year === nowYear) return { key: 'date:this-year', label: labels.thisYear }
  return { key: `date:year:${year}`, label: labels.year(year) }
}

const FULLWIDTH_RANGES: readonly (readonly [number, number])[] = [
  [0xff10, 0xff19],
  [0xff21, 0xff3a],
  [0xff41, 0xff5a],
]

function normalizeFirstChar(char: string): string {
  const code = char.codePointAt(0)
  if (code === undefined) return char
  const isFullwidth = FULLWIDTH_RANGES.some(([start, end]) => code >= start && code <= end)
  return isFullwidth ? String.fromCodePoint(code - 0xfee0) : char
}

/** 常用拼音字母边界的代表字；用 zh-CN 排序规则比较即可得到汉字拼音首字母。 */
const PINYIN_BOUNDARIES: readonly (readonly [string, string])[] = [
  ['阿', 'A'],
  ['八', 'B'],
  ['嚓', 'C'],
  ['搭', 'D'],
  ['蛾', 'E'],
  ['发', 'F'],
  ['噶', 'G'],
  ['哈', 'H'],
  ['击', 'J'],
  ['喀', 'K'],
  ['垃', 'L'],
  ['妈', 'M'],
  ['拿', 'N'],
  ['哦', 'O'],
  ['趴', 'P'],
  ['七', 'Q'],
  ['然', 'R'],
  ['撒', 'S'],
  ['他', 'T'],
  ['挖', 'W'],
  ['昔', 'X'],
  ['压', 'Y'],
  ['匝', 'Z'],
]

const HAN_COLLATOR = new Intl.Collator('zh-CN')

function pinyinInitial(char: string): string | null {
  const code = char.codePointAt(0)
  if (code === undefined || code < 0x4e00 || code > 0x9fff) return null
  let initial = 'A'
  for (const [boundary, letter] of PINYIN_BOUNDARIES) {
    if (HAN_COLLATOR.compare(char, boundary) >= 0) initial = letter
    else break
  }
  return initial
}

/** 名称分组：0–9、A–Z（汉字按拼音首字母），其余为“其他”。 */
function nameBucket(name: string, labels: FileGroupingLabels): GroupBucket {
  const first = Array.from(name.trim())[0]
  if (!first) return { key: 'name:other', label: labels.other }

  const normalized = normalizeFirstChar(first)
  const code = normalized.codePointAt(0)
  if (code !== undefined) {
    if (code >= 0x30 && code <= 0x39) return { key: 'name:digits', label: '0–9' }
    if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
      const letter = normalized.toUpperCase()
      return { key: `name:${letter}`, label: letter }
    }
  }

  const pinyin = pinyinInitial(normalized)
  if (pinyin) return { key: `name:${pinyin}`, label: pinyin }
  return { key: 'name:other', label: labels.other }
}

function valueOrDash(value: string | undefined): string {
  return value !== undefined && value.length > 0 ? value : '—'
}

function bucketOf(
  file: FileInfo,
  groupField: FileExplorerSortField,
  options: FileGroupingOptions,
): GroupBucket {
  const { labels } = options
  const isDirectory = file.type === FILE_TYPE.DIRECTORY

  // 文件夹没有有意义的大小（远端多为 0），按大小分组时统一归入文件夹组，避免散落在各区间。
  // 名称、日期、权限、所有者都有真实值，文件夹与文件一样进入对应分组；类型本身已区分目录。
  if (isDirectory && groupField === SORT_FIELD.SIZE) {
    return { key: `kind:${FILE_KIND.DIRECTORY}`, label: labels.kind(FILE_KIND.DIRECTORY) }
  }

  switch (groupField) {
    case SORT_FIELD.NAME:
      return nameBucket(file.name, labels)
    case SORT_FIELD.KIND: {
      const kind = fileKindOf(file)
      return { key: `kind:${kind}`, label: labels.kind(kind) }
    }
    case SORT_FIELD.SIZE:
      return sizeBucket(file.size ?? 0, labels)
    case SORT_FIELD.MODIFY_TIME:
      return dateBucket(file.modifyTime ?? 0, options.now, labels)
    case SORT_FIELD.PERMISSIONS: {
      const value = valueOrDash(file.permissions)
      return { key: `permissions:${value}`, label: value }
    }
    case SORT_FIELD.OWNER: {
      const value = valueOrDash(file.owner)
      return { key: `owner:${value}`, label: value }
    }
  }
}

function orderGroupFiles(
  items: readonly FileInfo[],
  folderOrder: FolderOrder,
  sortOrder: SortOrderWithDirection,
): FileInfo[] {
  if (folderOrder === FOLDER_ORDER.MIXED) return [...items]
  const folders = items.filter((file) => file.type === FILE_TYPE.DIRECTORY)
  const files = items.filter((file) => file.type !== FILE_TYPE.DIRECTORY)
  if (folderOrder === FOLDER_ORDER.ALWAYS_FIRST) return [...folders, ...files]
  return sortOrder === SORT_ORDER.ASC ? [...folders, ...files] : [...files, ...folders]
}

/** 按显式分组字段分组，并保持组内原有顺序；未分组时返回单一区间且不带标签。 */
export function groupFiles(
  files: readonly FileInfo[],
  options: FileGroupingOptions,
): FileGroupingResult {
  if (files.length === 0) return { files: [], groups: [] }

  const { groupField } = options
  if (groupField === null) {
    return {
      files: [...files],
      groups: [{ key: 'all', label: '', start: 0, count: files.length }],
    }
  }

  const order: string[] = []
  const buckets = new Map<string, { label: string; items: FileInfo[] }>()

  for (const file of files) {
    const bucket = bucketOf(file, groupField, options)
    let group = buckets.get(bucket.key)
    if (!group) {
      group = { label: bucket.label, items: [] }
      buckets.set(bucket.key, group)
      order.push(bucket.key)
    }
    group.items.push(file)
  }

  const groupedFiles: FileInfo[] = []
  const groups: FileGroupRange[] = []
  for (const key of order) {
    const group = buckets.get(key)
    if (!group) continue
    const start = groupedFiles.length
    const items = orderGroupFiles(group.items, options.folderOrder, options.sortOrder)
    groupedFiles.push(...items)
    groups.push({ key, label: group.label, start, count: items.length })
  }

  return { files: groupedFiles, groups }
}

/**
 * 折叠指定分组：把折叠组内的条目从 files 中移除并重建可见下标，
 * 选择/键盘/框选/全选/状态栏计数随之只作用于可见条目；组标题保留并携带总条目数。
 */
export function applyGroupCollapse(
  grouping: FileGroupingResult,
  collapsedKeys: ReadonlySet<string>,
): FileGroupingResult {
  if (collapsedKeys.size === 0) return grouping

  const files: FileInfo[] = []
  const groups: FileGroupRange[] = []
  let start = 0

  for (const group of grouping.groups) {
    const totalCount = group.totalCount ?? group.count
    const collapsed = collapsedKeys.has(group.key)
    if (!collapsed) {
      files.push(...grouping.files.slice(group.start, group.start + totalCount))
    }
    groups.push({
      key: group.key,
      label: group.label,
      start,
      count: collapsed ? 0 : totalCount,
      totalCount,
      collapsed,
    })
    if (!collapsed) start += totalCount
  }

  return { files, groups }
}
