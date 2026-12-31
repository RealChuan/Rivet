export const SORT_ORDER = {
  NONE: 'none',
  ASC: 'asc',
  DESC: 'desc',
} as const

export type SortOrder = (typeof SORT_ORDER)[keyof typeof SORT_ORDER]
export type SortOrderWithDirection = typeof SORT_ORDER.ASC | typeof SORT_ORDER.DESC

export const SORT_FIELD = {
  NAME: 'name',
  PERMISSIONS: 'permissions',
  OWNER: 'owner',
  KIND: 'kind',
  SIZE: 'size',
  MODIFY_TIME: 'modifyTime',
} as const

export type FileExplorerSortField = (typeof SORT_FIELD)[keyof typeof SORT_FIELD]

export const SORT_FIELD_VALUES = [
  SORT_FIELD.NAME,
  SORT_FIELD.PERMISSIONS,
  SORT_FIELD.OWNER,
  SORT_FIELD.KIND,
  SORT_FIELD.SIZE,
  SORT_FIELD.MODIFY_TIME,
] as const

export const SORT_ORDER_VALUES = [SORT_ORDER.NONE, SORT_ORDER.ASC, SORT_ORDER.DESC] as const

export const SORT_DIRECTION_VALUES = [SORT_ORDER.ASC, SORT_ORDER.DESC] as const
