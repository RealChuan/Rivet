import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORE_KEY } from '@shared/constants/index.js'
import { useUiStore } from '../../../stores/index.js'
import { PlaybackSection } from './PlaybackSection.js'

const configApiMock = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(() => Promise.resolve()),
}))

const dialogApiMock = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
}))

vi.mock('../../../api/config.js', () => ({ configApi: configApiMock }))
vi.mock('../../../api/dialog.js', () => ({ dialogApi: dialogApiMock }))
vi.mock('../../../components/ui/Select.js', () => {
  const SelectStub = ({
    value,
    onChange,
    options,
    testId,
  }: {
    value: string
    onChange: (value: string) => void
    options: { value: string; label: string }[]
    testId?: string
  }) => (
    <select data-testid={testId} value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
  return { default: SelectStub, Select: SelectStub }
})

function stubPlatform(platform: string): void {
  Object.defineProperty(window, 'electronAPI', {
    value: { env: { platform } },
    configurable: true,
  })
}

describe('PlaybackSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stubPlatform('win32')
    configApiMock.get.mockResolvedValue({
      mpv: { path: 'C:/mpv/mpv.exe', args: ['--hwdec=auto-safe'] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
    })
    dialogApiMock.showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ['D:/tools/mpv.exe'],
    })
    useUiStore.setState({ toasts: [] })
  })

  it('loads the configured mpv path and arguments and switches between players', async () => {
    render(<PlaybackSection />)

    await waitFor(() =>
      expect(screen.getByTestId('mpv-path')).toHaveProperty('value', 'C:/mpv/mpv.exe'),
    )
    expect(screen.getByTestId('mpv-args')).toHaveProperty('value', '--hwdec=auto-safe')
    expect(screen.queryByTestId('vlc-path')).toBeNull()
    expect(configApiMock.get).toHaveBeenCalledWith(STORE_KEY.PLAYER)

    await userEvent.selectOptions(screen.getByTestId('player-select'), 'vlc')

    expect(screen.queryByTestId('mpv-path')).toBeNull()
    expect(screen.getByTestId('vlc-path')).toHaveProperty('value', 'C:/vlc/vlc.exe')
    expect(screen.getByTestId('vlc-args')).toHaveProperty('value', '')
  })

  it('saves trimmed path and non-empty argument lines on blur for that player', async () => {
    render(<PlaybackSection />)
    await waitFor(() =>
      expect(screen.getByTestId('mpv-path')).toHaveProperty('value', 'C:/mpv/mpv.exe'),
    )

    const pathInput = screen.getByTestId('mpv-path')
    await userEvent.clear(pathInput)
    await userEvent.type(pathInput, '  C:/new/mpv.exe  ')
    await userEvent.tab()

    await waitFor(() =>
      expect(configApiMock.set).toHaveBeenCalledWith(STORE_KEY.PLAYER, {
        mpv: { path: 'C:/new/mpv.exe', args: ['--hwdec=auto-safe'] },
        vlc: { path: 'C:/vlc/vlc.exe', args: [] },
        potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
      }),
    )

    const argsInput = screen.getByTestId('mpv-args')
    await userEvent.clear(argsInput)
    await userEvent.type(argsInput, '--vo=gpu-next\n\n  --cache=yes  \n')
    await userEvent.tab()

    await waitFor(() =>
      expect(configApiMock.set).toHaveBeenLastCalledWith(STORE_KEY.PLAYER, {
        mpv: { path: 'C:/new/mpv.exe', args: ['--vo=gpu-next', '--cache=yes'] },
        vlc: { path: 'C:/vlc/vlc.exe', args: [] },
        potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
      }),
    )
  })

  it('browses for the executable and saves the selected path', async () => {
    render(<PlaybackSection />)
    await waitFor(() =>
      expect(screen.getByTestId('mpv-path')).toHaveProperty('value', 'C:/mpv/mpv.exe'),
    )

    await userEvent.click(screen.getByTestId('mpv-path-browse'))

    expect(dialogApiMock.showOpenDialog).toHaveBeenCalledWith({ properties: ['openFile'] })
    await waitFor(() =>
      expect(screen.getByTestId('mpv-path')).toHaveProperty('value', 'D:/tools/mpv.exe'),
    )
    expect(configApiMock.set).toHaveBeenCalledWith(STORE_KEY.PLAYER, {
      mpv: { path: 'D:/tools/mpv.exe', args: ['--hwdec=auto-safe'] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
    })
  })

  it('shows potplayer only on windows', async () => {
    const { unmount } = render(<PlaybackSection />)
    await waitFor(() =>
      expect(screen.getByTestId('mpv-path')).toHaveProperty('value', 'C:/mpv/mpv.exe'),
    )
    expect(screen.getByRole('option', { name: 'PotPlayer' })).not.toBeNull()
    expect(screen.getByTestId('player-protocols')).not.toBeNull()

    await userEvent.selectOptions(screen.getByTestId('player-select'), 'potplayer')
    expect(screen.getByTestId('potplayer-path')).toHaveProperty(
      'value',
      'C:/PotPlayer/PotPlayerMini64.exe',
    )
    expect(screen.getByTestId('potplayer-args')).toHaveProperty('value', '/volume=80')
    unmount()

    stubPlatform('darwin')
    render(<PlaybackSection />)
    await waitFor(() => expect(screen.getByTestId('mpv-path')).not.toBeNull())
    expect(screen.queryByRole('option', { name: 'PotPlayer' })).toBeNull()
  })

  it('默认选中第一个已配置路径的播放器', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: '', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
    })
    render(<PlaybackSection />)

    await waitFor(() =>
      expect(screen.getByTestId('player-select')).toHaveProperty('value', 'potplayer'),
    )
    expect(screen.getByTestId('potplayer-path')).toHaveProperty(
      'value',
      'C:/PotPlayer/PotPlayerMini64.exe',
    )
  })

  it('未失焦直接关闭时也会保存当前播放器编辑', async () => {
    const { unmount } = render(<PlaybackSection />)
    await waitFor(() =>
      expect(screen.getByTestId('mpv-path')).toHaveProperty('value', 'C:/mpv/mpv.exe'),
    )
    configApiMock.set.mockClear()

    const pathInput = screen.getByTestId('mpv-path')
    await userEvent.clear(pathInput)
    await userEvent.type(pathInput, 'C:/new/mpv.exe')
    unmount()

    await waitFor(() =>
      expect(configApiMock.set).toHaveBeenCalledWith(STORE_KEY.PLAYER, {
        mpv: { path: 'C:/new/mpv.exe', args: ['--hwdec=auto-safe'] },
        vlc: { path: 'C:/vlc/vlc.exe', args: [] },
        potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
      }),
    )
  })
})
