import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileViewPreferences } from '@shared/types/index.js'
import {
  DEFAULT_FILE_VIEW_PREFERENCES,
  FILE_VIEW_LAYOUT,
  ICON_SIZE,
  ROW_DENSITY,
  STORE_KEY,
} from '@shared/constants/index.js'
import { useUiStore } from '../../../stores/index.js'
import { useFileViewPreferencesStore } from '../stores/view-preferences.js'
import { FileViewControls } from './FileViewControls.js'

const configApiMock = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}))

vi.mock('../../../api/config.js', () => ({ configApi: configApiMock }))

beforeEach(() => {
  configApiMock.get.mockReset()
  configApiMock.set.mockReset()
  configApiMock.set.mockResolvedValue(undefined)
  useFileViewPreferencesStore.setState({ preferences: {} })
  useUiStore.setState({ showHiddenFiles: false })
})

const preferencesOf = (overrides: Partial<FileViewPreferences> = {}): FileViewPreferences => ({
  ...DEFAULT_FILE_VIEW_PREFERENCES,
  ...overrides,
})

describe('FileViewControls', () => {
  it('默认选中详细信息布局，点击图标按钮更新偏好并持久化', async () => {
    render(<FileViewControls connectionId="c1" />)

    expect(screen.getByTestId('view-layout-details').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('view-layout-icons').getAttribute('aria-pressed')).toBe('false')

    await userEvent.click(screen.getByTestId('view-layout-icons'))

    const expected = preferencesOf({ layout: FILE_VIEW_LAYOUT.ICONS })
    expect(useFileViewPreferencesStore.getState().preferences.c1).toEqual(expected)
    expect(configApiMock.set).toHaveBeenCalledWith(STORE_KEY.FILE_VIEW_PREFERENCES, {
      c1: expected,
    })
    expect(screen.getByTestId('view-layout-icons').getAttribute('aria-pressed')).toBe('true')
  })

  it('打开选项弹层：详细信息布局显示列表密度，不显示图标大小', async () => {
    render(<FileViewControls connectionId="c1" />)

    expect(screen.queryByTestId('view-options-panel')).toBeNull()
    await userEvent.click(screen.getByTestId('view-options'))

    const panel = await screen.findByTestId('view-options-panel')
    expect(panel).not.toBeNull()
    expect(screen.getByTestId('view-density-standard').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByTestId('view-icon-size-medium')).toBeNull()
  })

  it('在弹层内切换布局后更新选项区，并调整列表密度', async () => {
    render(<FileViewControls connectionId="c1" />)

    await userEvent.click(screen.getByTestId('view-options'))
    await userEvent.click(await screen.findByTestId('view-density-comfortable'))
    expect(useFileViewPreferencesStore.getState().preferences.c1?.rowDensity).toBe(
      ROW_DENSITY.COMFORTABLE,
    )

    await userEvent.click(screen.getByTestId('view-options-layout-icons'))

    expect(useFileViewPreferencesStore.getState().preferences.c1?.layout).toBe(
      FILE_VIEW_LAYOUT.ICONS,
    )
    expect(screen.queryByTestId('view-density-comfortable')).toBeNull()
    expect(screen.getByTestId('view-icon-size-medium').getAttribute('aria-pressed')).toBe('true')
  })

  it('图标布局下切换图标大小', async () => {
    useFileViewPreferencesStore.setState({
      preferences: {
        c1: preferencesOf({
          layout: FILE_VIEW_LAYOUT.ICONS,
          iconSize: ICON_SIZE.MEDIUM,
        }),
      },
    })
    render(<FileViewControls connectionId="c1" />)

    await userEvent.click(screen.getByTestId('view-options'))
    await userEvent.click(await screen.findByTestId('view-icon-size-large'))

    expect(useFileViewPreferencesStore.getState().preferences.c1?.iconSize).toBe(ICON_SIZE.LARGE)
    expect(screen.getByTestId('view-icon-size-large').getAttribute('aria-pressed')).toBe('true')
  })

  it('选项弹层内切换显示隐藏项目，与全局设置同一状态', async () => {
    render(<FileViewControls connectionId="c1" />)

    await userEvent.click(screen.getByTestId('view-options'))
    const switchControl = await screen.findByRole('switch', { name: 'fileView.showHidden' })

    await userEvent.click(switchControl)
    expect(useUiStore.getState().showHiddenFiles).toBe(true)

    await userEvent.click(switchControl)
    expect(useUiStore.getState().showHiddenFiles).toBe(false)
  })

  it('点击外部关闭选项弹层', async () => {
    render(<FileViewControls connectionId="c1" />)

    await userEvent.click(screen.getByTestId('view-options'))
    await screen.findByTestId('view-options-panel')

    await userEvent.click(document.body)

    await waitFor(() => expect(screen.queryByTestId('view-options-panel')).toBeNull())
  })
})
