import { SORT_FIELD, SORT_FIELD_VALUES, SORT_ORDER } from './sort.js'

/** 文件浏览区的布局类型。 */
export const FILE_VIEW_LAYOUT = {
  DETAILS: 'details',
  ICONS: 'icons',
} as const

export type FileViewLayout = (typeof FILE_VIEW_LAYOUT)[keyof typeof FILE_VIEW_LAYOUT]

export const FILE_VIEW_LAYOUT_VALUES = [FILE_VIEW_LAYOUT.DETAILS, FILE_VIEW_LAYOUT.ICONS] as const

/** 详细信息布局的行密度。 */
export const ROW_DENSITY = {
  COMPACT: 'compact',
  STANDARD: 'standard',
  COMFORTABLE: 'comfortable',
} as const

export type RowDensity = (typeof ROW_DENSITY)[keyof typeof ROW_DENSITY]

export const ROW_DENSITY_VALUES = [
  ROW_DENSITY.COMPACT,
  ROW_DENSITY.STANDARD,
  ROW_DENSITY.COMFORTABLE,
] as const

/** 图标布局的图标大小档位。 */
export const ICON_SIZE = {
  SMALL: 'small',
  MEDIUM: 'medium',
  LARGE: 'large',
} as const

export type IconSize = (typeof ICON_SIZE)[keyof typeof ICON_SIZE]

export const ICON_SIZE_VALUES = [ICON_SIZE.SMALL, ICON_SIZE.MEDIUM, ICON_SIZE.LARGE] as const

/**
 * 分组依据：不分组、跟随当前排序字段，或独立指定一个字段。
 * `sort` 是既有持久化值，保持兼容；其余取值与 SORT_FIELD 一致。
 */
export const GROUP_BY = {
  NONE: 'none',
  SORT: 'sort',
} as const

export type FileGroupBy =
  (typeof GROUP_BY)[keyof typeof GROUP_BY] | (typeof SORT_FIELD_VALUES)[number]

export const GROUP_BY_VALUES = [GROUP_BY.NONE, GROUP_BY.SORT, ...SORT_FIELD_VALUES] as const

/** 文件夹排序位置：跟随排序方向、永远最前、与文件混排。 */
export const FOLDER_ORDER = {
  FOLLOW: 'follow',
  ALWAYS_FIRST: 'always-first',
  MIXED: 'mixed',
} as const

export type FolderOrder = (typeof FOLDER_ORDER)[keyof typeof FOLDER_ORDER]

export const FOLDER_ORDER_VALUES = [
  FOLDER_ORDER.FOLLOW,
  FOLDER_ORDER.ALWAYS_FIRST,
  FOLDER_ORDER.MIXED,
] as const

export const DEFAULT_FILE_VIEW_PREFERENCES = {
  layout: FILE_VIEW_LAYOUT.DETAILS,
  rowDensity: ROW_DENSITY.STANDARD,
  iconSize: ICON_SIZE.MEDIUM,
  sortBy: SORT_FIELD.NAME,
  sortOrder: SORT_ORDER.ASC,
  folderOrder: FOLDER_ORDER.FOLLOW,
  groupBy: GROUP_BY.NONE,
} as const
