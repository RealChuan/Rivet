import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { useMpvPlayback } from './use-mpv-playback.js'

const mpvApiMock = vi.hoisted(() => ({
  play: vi.fn(),
  getPlayAddress: vi.fn(),
}))

const clipboardApiMock = vi.hoisted(() => ({
  writeText: vi.fn(),
}))

const addToast = vi.fn()

vi.mock('../../../api/mpv.js', () => ({ mpvApi: mpvApiMock }))
vi.mock('../../../api/clipboard.js', () => ({ clipboardApi: clipboardApiMock }))
vi.mock('../../../stores/index.js', () => ({
  useUiStore: (selector: (state: { addToast: typeof addToast }) => unknown) =>
    selector({ addToast }),
}))

describe('useMpvPlayback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mpvApiMock.play.mockResolvedValue(undefined)
    mpvApiMock.getPlayAddress.mockResolvedValue('sftp://alice:secret@host/movie.mkv')
    clipboardApiMock.writeText.mockResolvedValue(undefined)
  })

  it('forwards playback paths and start path to the mpv API', async () => {
    const { result } = renderHook(() => useMpvPlayback('s1'))

    await act(async () => {
      await result.current.play(['/a.mp4', '/b.mkv'], '/a.mp4')
    })

    expect(mpvApiMock.play).toHaveBeenCalledWith('s1', ['/a.mp4', '/b.mkv'], '/a.mp4')
    expect(addToast).not.toHaveBeenCalled()
  })

  it('shows an error toast when playback fails', async () => {
    mpvApiMock.play.mockRejectedValue(new Error('launch failed'))
    const { result } = renderHook(() => useMpvPlayback('s1'))

    await act(async () => {
      await result.current.play(['/a.mp4'], '/a.mp4')
    })

    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: TOAST_TYPE.ERROR, message: 'errors.UNKNOWN' }),
    )
  })

  it('copies the playback address and shows a success toast', async () => {
    const { result } = renderHook(() => useMpvPlayback('s1'))

    await act(async () => {
      await result.current.copyAddress('/movie.mkv')
    })

    expect(mpvApiMock.getPlayAddress).toHaveBeenCalledWith('s1', '/movie.mkv')
    expect(clipboardApiMock.writeText).toHaveBeenCalledWith('sftp://alice:secret@host/movie.mkv')
    expect(addToast).toHaveBeenCalledWith({
      type: TOAST_TYPE.SUCCESS,
      message: 'toast.mpvCopyAddressSuccess',
    })
  })

  it('does not write the clipboard and shows an error toast when address lookup fails', async () => {
    mpvApiMock.getPlayAddress.mockRejectedValue(new Error('no session'))
    const { result } = renderHook(() => useMpvPlayback('s1'))

    await act(async () => {
      await result.current.copyAddress('/movie.mkv')
    })

    expect(clipboardApiMock.writeText).not.toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: TOAST_TYPE.ERROR, message: 'errors.UNKNOWN' }),
    )
  })
})
