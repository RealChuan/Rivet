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

describe('PlaybackSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    configApiMock.get.mockResolvedValue({
      mpvPath: 'C:/mpv/mpv.exe',
      mpvArgs: ['--hwdec=auto-safe'],
    })
    dialogApiMock.showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ['D:/tools/mpv.exe'],
    })
    useUiStore.setState({ toasts: [] })
  })

  it('loads the configured mpv path and arguments', async () => {
    render(<PlaybackSection />)

    await waitFor(() =>
      expect(screen.getByTestId('mpv-path')).toHaveProperty('value', 'C:/mpv/mpv.exe'),
    )
    expect(screen.getByTestId('mpv-args')).toHaveProperty('value', '--hwdec=auto-safe')
    expect(configApiMock.get).toHaveBeenCalledWith(STORE_KEY.PLAYER)
  })

  it('saves trimmed path and non-empty argument lines on blur', async () => {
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
        mpvPath: 'C:/new/mpv.exe',
        mpvArgs: ['--hwdec=auto-safe'],
      }),
    )

    const argsInput = screen.getByTestId('mpv-args')
    await userEvent.clear(argsInput)
    await userEvent.type(argsInput, '--vo=gpu-next\n\n  --cache=yes  \n')
    await userEvent.tab()

    await waitFor(() =>
      expect(configApiMock.set).toHaveBeenLastCalledWith(STORE_KEY.PLAYER, {
        mpvPath: 'C:/new/mpv.exe',
        mpvArgs: ['--vo=gpu-next', '--cache=yes'],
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
      mpvPath: 'D:/tools/mpv.exe',
      mpvArgs: ['--hwdec=auto-safe'],
    })
  })
})
