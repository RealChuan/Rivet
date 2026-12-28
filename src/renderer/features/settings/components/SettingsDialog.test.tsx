import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_UI_FONT_FAMILY, STORE_KEY, UI_FONT_SIZE } from '@shared/constants/index.js'
import { useUiStore } from '../../../stores/index.js'
import { SettingsDialog } from './SettingsDialog.js'

const systemApiMock = vi.hoisted(() => ({
  getLogDir: vi.fn(() => Promise.resolve('/tmp/rivet/logs')),
  getCacheSize: vi.fn(() => Promise.resolve(2048)),
  clearCache: vi.fn(() => Promise.resolve(1024)),
  openLogDir: vi.fn(() => Promise.resolve()),
}))

const configApiMock = vi.hoisted(() => ({
  get: vi.fn(() => Promise.resolve(null)),
  set: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../api/system.js', () => ({ systemApi: systemApiMock }))

vi.mock('../../../api/config.js', () => ({ configApi: configApiMock }))

vi.mock('../../../api/transfer.js', () => ({
  transferApi: {
    setConcurrency: vi.fn(() => Promise.resolve()),
    getConcurrency: vi.fn(() => Promise.resolve(5)),
  },
}))

describe('SettingsDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(window, 'electronAPI', {
      value: { env: { platform: 'win32' } },
      configurable: true,
    })
    useUiStore.setState({
      fontFamily: DEFAULT_UI_FONT_FAMILY,
      minFontSize: UI_FONT_SIZE.DEFAULT,
    })
  })

  it('展示标题与分区入口', () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    expect(screen.getByText('settings.title')).not.toBeNull()
    expect(screen.getByText('settings.general')).not.toBeNull()
    expect(screen.getByText('settings.appearance.title')).not.toBeNull()
    expect(screen.getByText('settings.transfer')).not.toBeNull()
    expect(screen.getByText('settings.files')).not.toBeNull()
    expect(screen.getByText('settings.terminal')).not.toBeNull()
    expect(screen.getByText('settings.playback')).not.toBeNull()
    expect(screen.getByText('settings.maintenance')).not.toBeNull()
  })

  it('默认落在通用分区', () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    expect(screen.getByTestId('close-behavior')).not.toBeNull()
    expect(screen.queryByTestId('upload-concurrency')).toBeNull()
  })

  it('切到外观分区展示基础字体与最小字号设置', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.appearance.title'))

    expect(screen.getByTestId('font-family')).not.toBeNull()
    expect(screen.getByTestId('min-font-size')).not.toBeNull()
    expect(screen.queryByTestId('close-behavior')).toBeNull()
  })

  it('从字体列表选择内置字体并持久化', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.appearance.title'))
    await userEvent.click(screen.getByTestId('font-family'))
    await userEvent.click(await screen.findByRole('option', { name: 'Geist Mono Variable' }))

    expect(useUiStore.getState().fontFamily).toBe('Geist Mono Variable')
    expect(configApiMock.set).toHaveBeenCalledWith(
      STORE_KEY.UI,
      expect.objectContaining({ fontFamily: 'Geist Mono Variable' }),
    )
  })

  it('切到传输分区展示并发与限速设置', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.transfer'))

    expect(screen.getByTestId('upload-concurrency')).not.toBeNull()
    expect(screen.getByTestId('download-concurrency')).not.toBeNull()
    expect(screen.getByTestId('upload-speed-limit')).not.toBeNull()
    expect(screen.getByTestId('download-speed-limit')).not.toBeNull()
    expect(screen.getByText('settings.transferNote')).not.toBeNull()
  })

  it('切到播放器分区展示 mpv 路径与参数', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.playback'))

    expect(screen.getByTestId('mpv-path')).not.toBeNull()
    expect(screen.getByTestId('mpv-args')).not.toBeNull()
    expect(screen.getByTestId('player-select')).not.toBeNull()
  })

  it('支持从外部打开指定分区', () => {
    render(<SettingsDialog open section="playback" onClose={vi.fn()} />)

    expect(screen.getByTestId('mpv-path')).not.toBeNull()
  })

  it('切到文件分区展示隐藏文件开关', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.files'))

    expect(screen.getByText('settings.hiddenFiles.label')).not.toBeNull()
    expect(screen.queryByTestId('upload-concurrency')).toBeNull()
  })

  it('切到维护分区展示日志位置与缓存大小', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.maintenance'))

    expect(screen.getByText('/tmp/rivet/logs')).not.toBeNull()
    expect(await screen.findByText('2 KB')).not.toBeNull()
  })

  it('清除缓存后刷新大小', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.maintenance'))
    await screen.findByText('2 KB')

    await userEvent.click(screen.getByTestId('settings-clear-cache'))

    expect(systemApiMock.clearCache).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(systemApiMock.getCacheSize).toHaveBeenCalledTimes(2))
  })

  it('打开所在位置调用主进程', async () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    await userEvent.click(screen.getByText('settings.maintenance'))
    await userEvent.click(screen.getByTestId('settings-open-log-dir'))

    expect(systemApiMock.openLogDir).toHaveBeenCalledTimes(1)
  })

  it('关闭按钮触发 onClose', async () => {
    const onClose = vi.fn()
    render(<SettingsDialog open onClose={onClose} />)

    await userEvent.click(screen.getByText('common.action.close'))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('窗口右下角带拉伸把手', () => {
    render(<SettingsDialog open onClose={vi.fn()} />)

    expect(screen.getByTestId('dialog-resize-handle')).not.toBeNull()
  })

  it('关闭状态下不渲染内容', () => {
    render(<SettingsDialog open={false} onClose={vi.fn()} />)

    expect(screen.queryByText('settings.title')).toBeNull()
  })
})
