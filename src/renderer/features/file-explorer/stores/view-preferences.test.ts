import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileViewPreferences } from '@shared/types/index.js'
import {
  DEFAULT_FILE_VIEW_PREFERENCES,
  FILE_VIEW_LAYOUT,
  FOLDER_ORDER,
  GROUP_BY,
  ICON_SIZE,
  ROW_DENSITY,
  SORT_FIELD,
  SORT_ORDER,
  STORE_KEY,
} from '@shared/constants/index.js'

const configApiMock = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}))

vi.mock('../../../api/config.js', () => ({ configApi: configApiMock }))

import { selectFileViewPreferences, useFileViewPreferencesStore } from './view-preferences.js'

const preferencesOf = (overrides: Partial<FileViewPreferences> = {}): FileViewPreferences => ({
  ...DEFAULT_FILE_VIEW_PREFERENCES,
  ...overrides,
})

beforeEach(() => {
  configApiMock.get.mockReset()
  configApiMock.set.mockReset()
  configApiMock.set.mockResolvedValue(undefined)
  useFileViewPreferencesStore.setState({ preferences: {}, columnWidths: {} })
})

describe('file view preferences store', () => {
  it('加载时逐条校验，丢弃不完整或非法的条目', async () => {
    configApiMock.get.mockResolvedValue({
      c1: preferencesOf({
        layout: FILE_VIEW_LAYOUT.ICONS,
        rowDensity: ROW_DENSITY.COMPACT,
        iconSize: ICON_SIZE.LARGE,
        sortBy: SORT_FIELD.SIZE,
        sortOrder: SORT_ORDER.DESC,
        folderOrder: FOLDER_ORDER.MIXED,
        groupBy: GROUP_BY.SORT,
      }),
      c2: { layout: 'icons' },
      c3: {
        layout: 'grid',
        rowDensity: 'standard',
        iconSize: 'medium',
        sortBy: 'name',
        sortOrder: 'asc',
        folderOrder: 'follow',
        groupBy: 'none',
      },
      c4: { ...preferencesOf(), extra: true },
      c5: 'not-an-object',
      c6: {
        layout: 'details',
        rowDensity: 'standard',
        iconSize: 'medium',
        sortBy: 'unknown',
        sortOrder: 'asc',
        folderOrder: 'follow',
        groupBy: 'none',
      },
      c7: {
        layout: 'details',
        rowDensity: 'standard',
        iconSize: 'medium',
        sortBy: 'name',
        sortOrder: 'none',
        folderOrder: 'follow',
        groupBy: 'none',
      },
      c8: {
        layout: 'details',
        rowDensity: 'standard',
        iconSize: 'medium',
        sortBy: 'name',
        sortOrder: 'asc',
        folderOrder: 'first',
        groupBy: 'none',
      },
      c9: {
        layout: 'details',
        rowDensity: 'standard',
        iconSize: 'medium',
        sortBy: 'name',
        sortOrder: 'asc',
        folderOrder: 'follow',
        groupBy: 'kind',
      },
      c10: {
        layout: 'details',
        rowDensity: 'standard',
        iconSize: 'medium',
        sortBy: 'name',
        sortOrder: 'asc',
        folderOrder: 'follow',
        groupBy: 'unknown',
      },
    })

    await useFileViewPreferencesStore.getState().load()

    expect(useFileViewPreferencesStore.getState().preferences).toEqual({
      c1: preferencesOf({
        layout: FILE_VIEW_LAYOUT.ICONS,
        rowDensity: ROW_DENSITY.COMPACT,
        iconSize: ICON_SIZE.LARGE,
        sortBy: SORT_FIELD.SIZE,
        sortOrder: SORT_ORDER.DESC,
        folderOrder: FOLDER_ORDER.MIXED,
        groupBy: GROUP_BY.SORT,
      }),
      c4: preferencesOf(),
      c9: preferencesOf({ groupBy: SORT_FIELD.KIND }),
    })
  })

  it('配置缺失或读取失败时保持空表', async () => {
    configApiMock.get.mockResolvedValue(null)
    await useFileViewPreferencesStore.getState().load()
    expect(useFileViewPreferencesStore.getState().preferences).toEqual({})

    configApiMock.get.mockRejectedValue(new Error('boom'))
    await useFileViewPreferencesStore.getState().load()
    expect(useFileViewPreferencesStore.getState().preferences).toEqual({})
  })

  it('update 合并部分字段并立即持久化完整偏好', () => {
    useFileViewPreferencesStore.getState().update('c1', { layout: FILE_VIEW_LAYOUT.ICONS })
    useFileViewPreferencesStore.getState().update('c1', { sortBy: SORT_FIELD.SIZE })
    useFileViewPreferencesStore.getState().update('c1', { sortOrder: SORT_ORDER.DESC })
    useFileViewPreferencesStore.getState().update('c1', { folderOrder: FOLDER_ORDER.MIXED })
    useFileViewPreferencesStore.getState().update('c1', { groupBy: GROUP_BY.SORT })

    const expected = preferencesOf({
      layout: FILE_VIEW_LAYOUT.ICONS,
      sortBy: SORT_FIELD.SIZE,
      sortOrder: SORT_ORDER.DESC,
      folderOrder: FOLDER_ORDER.MIXED,
      groupBy: GROUP_BY.SORT,
    })
    expect(useFileViewPreferencesStore.getState().preferences).toEqual({ c1: expected })
    expect(configApiMock.set).toHaveBeenLastCalledWith(STORE_KEY.FILE_VIEW_PREFERENCES, {
      c1: expected,
    })
  })

  it('值未变化时不写盘', () => {
    useFileViewPreferencesStore.getState().update('c1', { layout: FILE_VIEW_LAYOUT.DETAILS })
    useFileViewPreferencesStore.getState().update('c1', { sortOrder: SORT_ORDER.ASC })
    useFileViewPreferencesStore.getState().update('c1', { groupBy: GROUP_BY.NONE })

    expect(useFileViewPreferencesStore.getState().preferences).toEqual({})
    expect(configApiMock.set).not.toHaveBeenCalled()
  })

  it('恢复为默认值后移除该连接的记录', () => {
    useFileViewPreferencesStore.setState({
      preferences: {
        c1: preferencesOf({
          iconSize: ICON_SIZE.LARGE,
          sortBy: SORT_FIELD.SIZE,
          folderOrder: FOLDER_ORDER.MIXED,
          groupBy: GROUP_BY.SORT,
        }),
      },
    })

    useFileViewPreferencesStore.getState().update('c1', { iconSize: ICON_SIZE.MEDIUM })
    expect(useFileViewPreferencesStore.getState().preferences.c1).toBeDefined()

    useFileViewPreferencesStore.getState().update('c1', {
      sortBy: SORT_FIELD.NAME,
      folderOrder: FOLDER_ORDER.FOLLOW,
      groupBy: GROUP_BY.NONE,
    })

    expect(useFileViewPreferencesStore.getState().preferences).toEqual({})
    expect(configApiMock.set).toHaveBeenLastCalledWith(STORE_KEY.FILE_VIEW_PREFERENCES, {})
  })

  it('列宽只保留在内存中，不写入配置，forget 时一并清理', () => {
    useFileViewPreferencesStore.getState().setColumnWidths('c1', { name: 420 })
    expect(useFileViewPreferencesStore.getState().columnWidths.c1).toEqual({ name: 420 })
    expect(configApiMock.set).not.toHaveBeenCalled()

    useFileViewPreferencesStore.getState().forget('c1')
    expect(useFileViewPreferencesStore.getState().columnWidths).toEqual({})
    expect(configApiMock.set).not.toHaveBeenCalled()
  })

  it('forget 只删除指定连接，无记录时不写盘', () => {
    useFileViewPreferencesStore.setState({
      preferences: {
        c1: preferencesOf({ layout: FILE_VIEW_LAYOUT.ICONS }),
        c2: preferencesOf({ iconSize: ICON_SIZE.LARGE }),
      },
    })

    useFileViewPreferencesStore.getState().forget('c1')

    expect(useFileViewPreferencesStore.getState().preferences).toEqual({
      c2: preferencesOf({ iconSize: ICON_SIZE.LARGE }),
    })
    expect(configApiMock.set).toHaveBeenCalledWith(STORE_KEY.FILE_VIEW_PREFERENCES, {
      c2: preferencesOf({ iconSize: ICON_SIZE.LARGE }),
    })

    configApiMock.set.mockClear()
    useFileViewPreferencesStore.getState().forget('missing')
    expect(configApiMock.set).not.toHaveBeenCalled()
  })
})

describe('selectFileViewPreferences', () => {
  it('连接无记录或未提供 connectionId 时回退到默认偏好', () => {
    const state = { preferences: { c1: preferencesOf({ layout: FILE_VIEW_LAYOUT.ICONS }) } }

    expect(selectFileViewPreferences(state, 'c1').layout).toBe(FILE_VIEW_LAYOUT.ICONS)
    expect(selectFileViewPreferences(state, 'c2')).toEqual(DEFAULT_FILE_VIEW_PREFERENCES)
    expect(selectFileViewPreferences(state, undefined)).toEqual(DEFAULT_FILE_VIEW_PREFERENCES)
  })
})
