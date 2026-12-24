import { afterEach, describe, expect, it, vi } from 'vitest'
import { probeImageDecoder } from './decoder-info.js'

class FakeImageDecoder {
  static isTypeSupported = vi.fn(() => Promise.resolve(true))
  tracks = {
    ready: Promise.resolve(),
    selectedTrack: { animated: true, frameCount: 12 },
  }
  completed = Promise.resolve()
  frameClose = vi.fn()
  close = vi.fn()
  decode = vi.fn(() =>
    Promise.resolve({
      image: {
        colorSpace: { primaries: 'bt709', transfer: 'iec61966-2-1' },
        close: this.frameClose,
      },
    }),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('probeImageDecoder', () => {
  it('reads animation, frame count and color space from the decoder', async () => {
    vi.stubGlobal('ImageDecoder', FakeImageDecoder)
    const fetchMock = vi.fn(() => Promise.resolve({ ok: true, body: new ReadableStream() }))
    vi.stubGlobal('fetch', fetchMock)

    const info = await probeImageDecoder(
      'rivet-image://media/?session=s1&path=%2Fa.png&v=1-5',
      'image/png',
      new AbortController().signal,
    )

    expect(info).toEqual({ animated: true, frameCount: 12, colorSpace: 'sRGB' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns null for unsupported types or missing decoders', async () => {
    const signal = new AbortController().signal
    expect(await probeImageDecoder('rivet-image://x', 'image/png', signal)).toBeNull()

    class UnsupportedImageDecoder {
      static isTypeSupported = vi.fn(() => Promise.resolve(false))
    }
    vi.stubGlobal('ImageDecoder', UnsupportedImageDecoder)
    expect(await probeImageDecoder('rivet-image://x', 'image/svg+xml', signal)).toBeNull()
  })

  it('returns null when decoding fails', async () => {
    class BrokenDecoder {
      static isTypeSupported = vi.fn(() => Promise.resolve(true))
      tracks = { ready: Promise.resolve(), selectedTrack: null }
      completed = Promise.resolve()
      close = vi.fn()
    }
    vi.stubGlobal('ImageDecoder', BrokenDecoder)
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: true, body: new ReadableStream() })),
    )

    expect(
      await probeImageDecoder(
        'rivet-image://media/?session=s1&path=%2Fa.png&v=1-5',
        'image/png',
        new AbortController().signal,
      ),
    ).toBeNull()
  })
})
