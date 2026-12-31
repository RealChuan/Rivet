import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileViewPreferences } from '@shared/types/index.js'
import {
  DEFAULT_FILE_VIEW_PREFERENCES,
  FILE_VIEW_LAYOUT,
  FOLDER_ORDER,
  GROUP_BY,
  SORT_FIELD,
  SORT_ORDER,
  STORE_KEY,
} from '@shared/constants/index.js'
import { useFileViewPreferencesStore } from '../stores/view-preferences.js'
import { FileSortControls } from './FileSortControls.js'

const configApiMock = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}))

vi.mock('../../../api/config.js', () => ({ configApi: configApiMock }))

const preferencesOf = (overrides: Partial<FileViewPreferences> = {}): FileViewPreferences => ({
  ...DEFAULT_FILE_VIEW_PREFERENCES,
  ...overrides,
})

beforeEach(() => {
  configApiMock.get.mockReset()
  configApiMock.set.mockReset()
  configApiMock.set.mockResolvedValue(undefined)
  useFileViewPreferencesStore.setState({ preferences: {} })
})

describe('FileSortControls', () => {
  it('打开排序面板展示默认名称升序、不分组、文件夹跟随排序', async () => {
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    expect(screen.queryByTestId('sort-options-panel')).toBeNull()
    await userEvent.click(screen.getByTestId('sort-options'))

    expect(await screen.findByTestId('sort-options-panel')).not.toBeNull()
    expect(screen.getByTestId('sort-field-name').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('sort-order-asc').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('sort-group-none').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('sort-group-sort').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('sort-folders-follow').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('sort-folders-first').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('sort-folders-mixed').getAttribute('aria-pressed')).toBe('false')
  })

  it('非 SFTP 连接不展示权限与所有者排序字段', async () => {
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    await userEvent.click(screen.getByTestId('sort-options'))

    await screen.findByTestId('sort-options-panel')
    expect(screen.queryByTestId('sort-field-permissions')).toBeNull()
    expect(screen.queryByTestId('sort-field-owner')).toBeNull()
    expect(screen.getByTestId('sort-field-size')).not.toBeNull()
  })

  it('SFTP 连接展示权限与所有者排序字段', async () => {
    render(<FileSortControls connectionId="c1" isSftp />)

    await userEvent.click(screen.getByTestId('sort-options'))

    await screen.findByTestId('sort-options-panel')
    expect(screen.getByTestId('sort-field-permissions')).not.toBeNull()
    expect(screen.getByTestId('sort-field-owner')).not.toBeNull()
  })

  it('切换排序字段保留当前方向并持久化完整偏好', async () => {
    useFileViewPreferencesStore.setState({
      preferences: {
        c1: preferencesOf({ layout: FILE_VIEW_LAYOUT.ICONS, sortOrder: SORT_ORDER.DESC }),
      },
    })
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    await userEvent.click(screen.getByTestId('sort-options'))
    await userEvent.click(await screen.findByTestId('sort-field-size'))

    const expected = preferencesOf({
      layout: FILE_VIEW_LAYOUT.ICONS,
      sortBy: SORT_FIELD.SIZE,
      sortOrder: SORT_ORDER.DESC,
    })
    expect(useFileViewPreferencesStore.getState().preferences.c1).toEqual(expected)
    expect(configApiMock.set).toHaveBeenCalledWith(STORE_KEY.FILE_VIEW_PREFERENCES, {
      c1: expected,
    })
    expect(screen.getByTestId('sort-field-size').getAttribute('aria-pressed')).toBe('true')
  })

  it('切换升降序', async () => {
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    await userEvent.click(screen.getByTestId('sort-options'))
    await userEvent.click(await screen.findByTestId('sort-order-desc'))

    expect(useFileViewPreferencesStore.getState().preferences.c1?.sortOrder).toBe(SORT_ORDER.DESC)
    expect(screen.getByTestId('sort-order-desc').getAttribute('aria-pressed')).toBe('true')
  })

  it('切换文件夹位置：跟随排序、永远最前、混在一起', async () => {
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    await userEvent.click(screen.getByTestId('sort-options'))
    await userEvent.click(await screen.findByTestId('sort-folders-first'))

    expect(useFileViewPreferencesStore.getState().preferences.c1?.folderOrder).toBe(
      FOLDER_ORDER.ALWAYS_FIRST,
    )
    expect(screen.getByTestId('sort-folders-first').getAttribute('aria-pressed')).toBe('true')

    await userEvent.click(screen.getByTestId('sort-folders-mixed'))
    expect(useFileViewPreferencesStore.getState().preferences.c1?.folderOrder).toBe(
      FOLDER_ORDER.MIXED,
    )
    expect(screen.getByTestId('sort-folders-mixed').getAttribute('aria-pressed')).toBe('true')

    await userEvent.click(screen.getByTestId('sort-folders-follow'))
    expect(useFileViewPreferencesStore.getState().preferences.c1).toBeUndefined()
    expect(screen.getByTestId('sort-folders-follow').getAttribute('aria-pressed')).toBe('true')
  })

  it('切换分组依据：不分组或与排序相同', async () => {
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    await userEvent.click(screen.getByTestId('sort-options'))
    await userEvent.click(await screen.findByTestId('sort-group-sort'))

    expect(useFileViewPreferencesStore.getState().preferences.c1?.groupBy).toBe(GROUP_BY.SORT)
    expect(screen.getByTestId('sort-group-sort').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('sort-group-none').getAttribute('aria-pressed')).toBe('false')

    await userEvent.click(screen.getByTestId('sort-group-none'))
    expect(useFileViewPreferencesStore.getState().preferences.c1).toBeUndefined()
    expect(screen.getByTestId('sort-group-none').getAttribute('aria-pressed')).toBe('true')
  })

  it('分组依据可独立指定字段并持久化', async () => {
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    await userEvent.click(screen.getByTestId('sort-options'))
    await screen.findByTestId('sort-options-panel')
    expect(screen.getByTestId('sort-group-name')).not.toBeNull()
    expect(screen.getByTestId('sort-group-kind')).not.toBeNull()
    expect(screen.getByTestId('sort-group-size')).not.toBeNull()
    expect(screen.getByTestId('sort-group-modify-time')).not.toBeNull()
    expect(screen.queryByTestId('sort-group-permissions')).toBeNull()
    expect(screen.queryByTestId('sort-group-owner')).toBeNull()

    await userEvent.click(screen.getByTestId('sort-group-kind'))
    expect(useFileViewPreferencesStore.getState().preferences.c1?.groupBy).toBe(SORT_FIELD.KIND)
    expect(screen.getByTestId('sort-group-kind').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('sort-group-none').getAttribute('aria-pressed')).toBe('false')
  })

  it('SFTP 连接提供权限与所有者分组依据', async () => {
    render(<FileSortControls connectionId="c1" isSftp />)

    await userEvent.click(screen.getByTestId('sort-options'))
    await screen.findByTestId('sort-options-panel')
    expect(screen.getByTestId('sort-group-permissions')).not.toBeNull()
    expect(screen.getByTestId('sort-group-owner')).not.toBeNull()
  })

  it('点击外部关闭排序面板', async () => {
    render(<FileSortControls connectionId="c1" isSftp={false} />)

    await userEvent.click(screen.getByTestId('sort-options'))
    await screen.findByTestId('sort-options-panel')

    await userEvent.click(document.body)

    await waitFor(() => expect(screen.queryByTestId('sort-options-panel')).toBeNull())
  })
})
