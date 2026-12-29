import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { usePlayerPlayback } from './use-player-playback.js'

const playerApiMock = vi.hoisted(() => ({
  play: vi.fn(),
  getPlayAddress: vi.fn(),
}))

const clipboardApiMock = vi.hoisted(() => ({
  writeText: vi.fn(),
}))

const configApiMock = vi.hoisted(() => ({
  get: vi.fn(),
}))

const addToast = vi.fn()

vi.mock('../../../api/player.js', () => ({ playerApi: playerApiMock }))
vi.mock('../../../api/clipboard.js', () => ({ clipboardApi: clipboardApiMock }))
vi.mock('../../../api/config.js', () => ({ configApi: configApiMock }))
vi.mock('../../../stores/index.js', () => ({
  useUiStore: (selector: (state: { addToast: typeof addToast }) => unknown) =>
    selector({ addToast }),
}))

function stubPlatform(platform: string): void {
  Object.defineProperty(window, 'electronAPI', {
    value: { env: { platform } },
    configurable: true,
  })
}

describe('usePlayerPlayback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stubPlatform('win32')
    playerApiMock.play.mockResolvedValue(undefined)
    playerApiMock.getPlayAddress.mockResolvedValue('sftp://alice:secret@host/movie.mkv')
    clipboardApiMock.writeText.mockResolvedValue(undefined)
    configApiMock.get.mockResolvedValue({
      mpv: { path: 'C:/mpv/mpv.exe', args: [] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: '', args: [] },
    })
  })

  it('lists configured players in definition order', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: '', args: [] },
    })
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.refreshConfiguredPlayers()
    })
    expect(result.current.configuredPlayers).toEqual(['vlc'])
  })

  it('lists configured potplayer only on windows', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: '', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] },
    })
    const { result } = renderHook(() => usePlayerPlayback('s1', 'webdav'))

    await act(async () => {
      await result.current.refreshConfiguredPlayers()
    })
    expect(result.current.configuredPlayers).toEqual(['potplayer'])

    stubPlatform('darwin')
    await act(async () => {
      await result.current.refreshConfiguredPlayers()
    })
    expect(result.current.configuredPlayers).toEqual([])
  })

  it('hides potplayer for sftp and smb sessions', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] },
    })

    for (const protocol of ['sftp', 'smb'] as const) {
      const { result } = renderHook(() => usePlayerPlayback('s1', protocol))
      await act(async () => {
        await result.current.refreshConfiguredPlayers()
      })
      expect(result.current.configuredPlayers).toEqual(['vlc'])
    }
  })

  it('offers potplayer for webdav and s3 sessions', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] },
    })

    for (const protocol of ['webdav', 's3'] as const) {
      const { result } = renderHook(() => usePlayerPlayback('s1', protocol))
      await act(async () => {
        await result.current.refreshConfiguredPlayers()
      })
      expect(result.current.configuredPlayers).toEqual(['vlc', 'potplayer'])
    }
  })

  it('plays with the chosen player', async () => {
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.playWithPlayer('vlc', ['/a.mp4', '/b.mkv'], '/a.mp4')
    })

    expect(playerApiMock.play).toHaveBeenCalledWith('vlc', 's1', ['/a.mp4', '/b.mkv'], '/a.mp4')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('auto-play picks the first configured player', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: '', args: [] },
    })
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.play(['/a.mp4'], '/a.mp4')
    })

    expect(playerApiMock.play).toHaveBeenCalledWith('vlc', 's1', ['/a.mp4'], '/a.mp4')
  })

  it('auto-play reports an unsupported protocol when configured players cannot handle it', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: '', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] },
    })
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.play(['/a.mp4'], '/a.mp4')
    })

    expect(playerApiMock.play).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith({
      type: TOAST_TYPE.ERROR,
      message: 'errors.PLAYER_PROTOCOL_UNSUPPORTED',
    })
  })

  it('auto-play shows a toast when no player is configured', async () => {
    configApiMock.get.mockResolvedValue({
      mpv: { path: '', args: [] },
      vlc: { path: '  ', args: [] },
      potplayer: { path: '', args: [] },
    })
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.play(['/a.mp4'], '/a.mp4')
    })

    expect(playerApiMock.play).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith({
      type: TOAST_TYPE.ERROR,
      message: 'errors.PLAYER_NOT_CONFIGURED',
    })
  })

  it('shows an error toast when playback fails', async () => {
    playerApiMock.play.mockRejectedValue(new Error('launch failed'))
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.playWithPlayer('mpv', ['/a.mp4'], '/a.mp4')
    })

    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: TOAST_TYPE.ERROR, message: 'errors.UNKNOWN' }),
    )
  })

  it('copies the playback address and shows a success toast', async () => {
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.copyAddress('/movie.mkv')
    })

    expect(playerApiMock.getPlayAddress).toHaveBeenCalledWith('s1', '/movie.mkv')
    expect(clipboardApiMock.writeText).toHaveBeenCalledWith('sftp://alice:secret@host/movie.mkv')
    expect(addToast).toHaveBeenCalledWith({
      type: TOAST_TYPE.SUCCESS,
      message: 'toast.copyPlayAddressSuccess',
    })
  })

  it('does not write the clipboard and shows an error toast when address lookup fails', async () => {
    playerApiMock.getPlayAddress.mockRejectedValue(new Error('no session'))
    const { result } = renderHook(() => usePlayerPlayback('s1', 'sftp'))

    await act(async () => {
      await result.current.copyAddress('/movie.mkv')
    })

    expect(clipboardApiMock.writeText).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: TOAST_TYPE.ERROR, message: 'errors.UNKNOWN' }),
    )
  })
})
