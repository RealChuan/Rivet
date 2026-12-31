import { create } from 'zustand'
import type { FileViewPreferences, FileViewPreferencesMap } from '@shared/types/index.js'
import {
  DEFAULT_FILE_VIEW_PREFERENCES,
  FILE_VIEW_LAYOUT_VALUES,
  FOLDER_ORDER_VALUES,
  GROUP_BY_VALUES,
  ICON_SIZE_VALUES,
  ROW_DENSITY_VALUES,
  SORT_DIRECTION_VALUES,
  SORT_FIELD_VALUES,
  STORE_KEY,
} from '@shared/constants/index.js'
import type { ColumnWidths } from '../hooks/use-column-resizing.js'
import { configApi } from '../../../api/config.js'

export interface FileViewPreferencesStore {
  preferences: FileViewPreferencesMap
  /** 连接级列宽只保存在本次运行内存中（连接删除时清理），不写入磁盘配置。 */
  columnWidths: Record<string, Partial<ColumnWidths>>
  /** 从配置加载一次；失败时保持空表，不阻塞启动。 */
  load: () => Promise<void>
  /** 合并更新单个连接的偏好；恢复为默认值时移除该项。 */
  update: (connectionId: string, patch: Partial<FileViewPreferences>) => void
  /** 记录本次运行内用户调整的列宽，不触发配置落盘。 */
  setColumnWidths: (connectionId: string, widths: Partial<ColumnWidths>) => void
  /** 连接被删除时丢弃记录，避免留下再也用不到的孤儿键。 */
  forget: (connectionId: string) => void
}

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && values.some((item) => item === value)

const parsePreferences = (value: unknown): FileViewPreferences | null => {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const { layout, rowDensity, iconSize, sortBy, sortOrder, folderOrder, groupBy } = record
  if (
    !isOneOf(FILE_VIEW_LAYOUT_VALUES, layout) ||
    !isOneOf(ROW_DENSITY_VALUES, rowDensity) ||
    !isOneOf(ICON_SIZE_VALUES, iconSize) ||
    !isOneOf(SORT_FIELD_VALUES, sortBy) ||
    !isOneOf(SORT_DIRECTION_VALUES, sortOrder) ||
    !isOneOf(FOLDER_ORDER_VALUES, folderOrder) ||
    !isOneOf(GROUP_BY_VALUES, groupBy)
  ) {
    return null
  }
  return { layout, rowDensity, iconSize, sortBy, sortOrder, folderOrder, groupBy }
}

/** 配置是 `unknown`，逐条校验；任何字段不合法的条目直接丢弃。 */
function normalizePreferences(value: unknown): FileViewPreferencesMap {
  if (typeof value !== 'object' || value === null) return {}

  const preferences: FileViewPreferencesMap = {}
  for (const [connectionId, raw] of Object.entries(value)) {
    const parsed = parsePreferences(raw)
    if (parsed) preferences[connectionId] = parsed
  }
  return preferences
}

const preferencesEqual = (a: FileViewPreferences, b: FileViewPreferences): boolean =>
  a.layout === b.layout &&
  a.rowDensity === b.rowDensity &&
  a.iconSize === b.iconSize &&
  a.sortBy === b.sortBy &&
  a.sortOrder === b.sortOrder &&
  a.folderOrder === b.folderOrder &&
  a.groupBy === b.groupBy

function isDefaultPreferences(preferences: FileViewPreferences): boolean {
  return preferencesEqual(preferences, DEFAULT_FILE_VIEW_PREFERENCES)
}

function persist(preferences: FileViewPreferencesMap): void {
  void configApi.set(STORE_KEY.FILE_VIEW_PREFERENCES, preferences)
}

export const selectFileViewPreferences = (
  state: Pick<FileViewPreferencesStore, 'preferences'>,
  connectionId: string | undefined,
): FileViewPreferences =>
  (connectionId ? state.preferences[connectionId] : undefined) ?? DEFAULT_FILE_VIEW_PREFERENCES

export const selectColumnWidths = (
  state: Pick<FileViewPreferencesStore, 'columnWidths'>,
  connectionId: string | undefined,
): Partial<ColumnWidths> | undefined =>
  connectionId ? state.columnWidths[connectionId] : undefined

export const useFileViewPreferencesStore = create<FileViewPreferencesStore>((set, get) => ({
  preferences: {},
  columnWidths: {},

  load: async () => {
    try {
      const value = await configApi.get<unknown>(STORE_KEY.FILE_VIEW_PREFERENCES)
      set({ preferences: normalizePreferences(value) })
    } catch {
      // 读取失败保持空表：视图偏好是辅助功能，不该拖住启动。
      set({ preferences: {} })
    }
  },

  update: (connectionId, patch) => {
    const current = get().preferences[connectionId] ?? DEFAULT_FILE_VIEW_PREFERENCES
    const next: FileViewPreferences = {
      layout: patch.layout ?? current.layout,
      rowDensity: patch.rowDensity ?? current.rowDensity,
      iconSize: patch.iconSize ?? current.iconSize,
      sortBy: patch.sortBy ?? current.sortBy,
      sortOrder: patch.sortOrder ?? current.sortOrder,
      folderOrder: patch.folderOrder ?? current.folderOrder,
      groupBy: patch.groupBy ?? current.groupBy,
    }
    if (preferencesEqual(next, current)) return

    const preferences = { ...get().preferences }
    if (isDefaultPreferences(next)) delete preferences[connectionId]
    else preferences[connectionId] = next

    set({ preferences })
    persist(preferences)
  },

  setColumnWidths: (connectionId, widths) => {
    const columnWidths = { ...get().columnWidths }
    if (Object.keys(widths).length === 0) delete columnWidths[connectionId]
    else columnWidths[connectionId] = widths
    set({ columnWidths })
  },

  forget: (connectionId) => {
    const hasPreferences = connectionId in get().preferences
    const hasColumnWidths = connectionId in get().columnWidths
    if (!hasPreferences && !hasColumnWidths) return

    if (hasPreferences) {
      const preferences = { ...get().preferences }
      delete preferences[connectionId]
      set({ preferences })
      persist(preferences)
    }
    if (hasColumnWidths) {
      const columnWidths = { ...get().columnWidths }
      delete columnWidths[connectionId]
      set({ columnWidths })
    }
  },
}))
