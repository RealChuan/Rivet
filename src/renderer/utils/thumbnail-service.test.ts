import { describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import {
  ThumbnailService,
  getSharedThumbnailService,
  thumbnailKeyOf,
  type ThumbnailServiceOptions,
} from './thumbnail-service.js'

function imageFile(name: string, modifyTime = 1, size = 10): FileInfo {
  return {
    name,
    type: 'file',
    size,
    modifyTime,
    absolutePath: `/photos/${name}`,
    isHidden: false,
  }
}

function blobOf(bytes: number[], type = 'image/webp'): Blob {
  return new Blob([new Uint8Array(bytes)], { type })
}

function createOptions(overrides: Partial<ThumbnailServiceOptions> = {}) {
  const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(() => Promise.resolve(null))
  const putThumbnail = vi.fn<ThumbnailServiceOptions['putThumbnail']>(() => Promise.resolve())
  const fetchBlob = vi.fn<ThumbnailServiceOptions['fetchBlob']>(() =>
    Promise.resolve(blobOf([1, 2, 3])),
  )
  const generate = vi.fn<ThumbnailServiceOptions['generate']>(() =>
    Promise.resolve(blobOf([9, 8, 7])),
  )
  const encodeDataUrl = vi.fn<ThumbnailServiceOptions['encodeDataUrl']>(
    (bytes) => `data:thumb,${Array.from(bytes).join('.')}`,
  )
  const options: ThumbnailServiceOptions = {
    getThumbnail,
    putThumbnail,
    sourceUrl: (sessionId, file) =>
      `rivet-image://media/?session=${sessionId}&path=${file.absolutePath}`,
    generate,
    fetchBlob,
    encodeDataUrl,
    concurrency: 2,
    maxBytes: 1024,
    maxEntries: 20,
    ...overrides,
  }
  return {
    options,
    getThumbnail: vi.mocked(options.getThumbnail),
    putThumbnail: vi.mocked(options.putThumbnail),
    fetchBlob: vi.mocked(options.fetchBlob),
    generate: vi.mocked(options.generate),
    encodeDataUrl: vi.mocked(options.encodeDataUrl),
  }
}

describe('ThumbnailService', () => {
  it('serves disk-cached thumbnails without fetching or generating', async () => {
    const deps = createOptions({
      getThumbnail: vi.fn<ThumbnailServiceOptions['getThumbnail']>(() =>
        Promise.resolve(new Uint8Array([1, 2, 3])),
      ),
    })
    const service = new ThumbnailService(deps.options)
    const file = imageFile('a.png')
    const key = thumbnailKeyOf('s1', file)

    expect(service.getSnapshot(key)).toEqual({ status: 'loading' })
    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(service.getSnapshot(key).status).toBe('ready'))

    expect(service.getSnapshot(key)).toEqual({ status: 'ready', dataUrl: 'data:thumb,1.2.3' })
    expect(deps.fetchBlob).not.toHaveBeenCalled()
    expect(deps.generate).not.toHaveBeenCalled()
    expect(deps.putThumbnail).not.toHaveBeenCalled()
  })

  it('fetches, generates, persists and caches thumbnails on miss', async () => {
    const deps = createOptions()
    const service = new ThumbnailService(deps.options)
    const file = imageFile('b.png')
    const key = thumbnailKeyOf('s1', file)

    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(service.getSnapshot(key).status).toBe('ready'))

    expect(deps.getThumbnail).toHaveBeenCalledWith('s1', file)
    expect(deps.fetchBlob).toHaveBeenCalledWith(
      `rivet-image://media/?session=s1&path=/photos/b.png`,
      expect.any(AbortSignal),
    )
    expect(deps.generate).toHaveBeenCalledTimes(1)
    expect(deps.putThumbnail).toHaveBeenCalledTimes(1)
    const saved = deps.putThumbnail.mock.calls[0]?.[2]
    expect(Array.from(saved ?? [])).toEqual([9, 8, 7])
    expect(service.getSnapshot(key)).toEqual({ status: 'ready', dataUrl: 'data:thumb,9.8.7' })
  })

  it('marks failures once and does not retry', async () => {
    const deps = createOptions({
      fetchBlob: vi.fn<ThumbnailServiceOptions['fetchBlob']>(() =>
        Promise.reject(new Error('network failed')),
      ),
    })
    const service = new ThumbnailService(deps.options)
    const file = imageFile('c.png')
    const key = thumbnailKeyOf('s1', file)

    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(service.getSnapshot(key)).toEqual({ status: 'failed' }))

    service.ensure('s1', file, true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(deps.fetchBlob).toHaveBeenCalledTimes(1)
    expect(deps.generate).not.toHaveBeenCalled()
  })

  it('runs at most two jobs concurrently and prioritizes high-priority rows', async () => {
    const pending: Array<{ name: string; resolve: (value: Uint8Array | null) => void }> = []
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(
      (_sessionId, file) =>
        new Promise<Uint8Array | null>((resolve) => {
          pending.push({ name: file.name, resolve })
        }),
    )
    const deps = createOptions({
      getThumbnail,
      encodeDataUrl: () => 'data:thumb,x',
    })
    const service = new ThumbnailService(deps.options)
    const files = ['a.png', 'b.png', 'c.png', 'd.png'].map((name) => imageFile(name))

    service.ensure('s1', files[0] ?? imageFile('a.png'), false)
    service.ensure('s1', files[1] ?? imageFile('b.png'), false)
    service.ensure('s1', files[2] ?? imageFile('c.png'), false)
    service.ensure('s1', files[3] ?? imageFile('d.png'), true)

    expect(pending.map((entry) => entry.name)).toEqual(['a.png', 'b.png'])

    pending[1]?.resolve(new Uint8Array([2]))
    await vi.waitFor(() =>
      expect(pending.map((entry) => entry.name)).toEqual(['a.png', 'b.png', 'd.png']),
    )

    pending[2]?.resolve(new Uint8Array([4]))
    pending[0]?.resolve(new Uint8Array([1]))
    await vi.waitFor(() =>
      expect(pending.map((entry) => entry.name)).toEqual(['a.png', 'b.png', 'd.png', 'c.png']),
    )
    pending[3]?.resolve(new Uint8Array([3]))
    await vi.waitFor(() => {
      for (const file of files) {
        expect(service.getSnapshot(thumbnailKeyOf('s1', file)).status).toBe('ready')
      }
    })
  })

  it('evicts released thumbnails when over budget and keeps demanded ones', async () => {
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(() =>
      Promise.resolve(new Uint8Array([8])),
    )
    const deps = createOptions({
      getThumbnail,
      encodeDataUrl: (bytes) => 'x'.repeat(bytes[0] ?? 0),
      maxBytes: 20,
    })
    const service = new ThumbnailService(deps.options)
    const a = imageFile('a.png')
    const b = imageFile('b.png')
    const c = imageFile('c.png')
    const d = imageFile('d.png')
    const keyA = thumbnailKeyOf('s1', a)
    const keyC = thumbnailKeyOf('s1', c)

    service.ensure('s1', a, false)
    await vi.waitFor(() => expect(service.getSnapshot(keyA).status).toBe('ready'))
    service.release('s1', a)
    service.ensure('s1', b, false)
    await vi.waitFor(() =>
      expect(service.getSnapshot(thumbnailKeyOf('s1', b)).status).toBe('ready'),
    )
    service.release('s1', b)
    service.ensure('s1', c, false)
    await vi.waitFor(() => expect(service.getSnapshot(keyC).status).toBe('ready'))

    expect(service.getSnapshot(keyA)).toEqual({ status: 'loading' })
    expect(service.getSnapshot(keyC).status).toBe('ready')
    expect(getThumbnail).toHaveBeenCalledTimes(3)

    service.ensure('s1', d, false)
    await vi.waitFor(() =>
      expect(service.getSnapshot(thumbnailKeyOf('s1', d)).status).toBe('ready'),
    )
    expect(service.getSnapshot(keyC).status).toBe('ready')

    service.ensure('s1', a, false)
    await vi.waitFor(() => expect(service.getSnapshot(keyA).status).toBe('ready'))
    expect(getThumbnail).toHaveBeenCalledTimes(5)
  })

  it('keeps demanded thumbnails ready even when they exceed the budget', async () => {
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(() =>
      Promise.resolve(new Uint8Array([9])),
    )
    const deps = createOptions({
      getThumbnail,
      encodeDataUrl: () => 'data:thumb,x',
      maxBytes: 1,
      maxEntries: 1,
    })
    const service = new ThumbnailService(deps.options)
    const files = ['a.png', 'b.png', 'c.png'].map((name) => imageFile(name))

    for (const file of files) service.ensure('s1', file, false)
    await vi.waitFor(() => {
      for (const file of files) {
        expect(service.getSnapshot(thumbnailKeyOf('s1', file)).status).toBe('ready')
      }
    })
    expect(getThumbnail).toHaveBeenCalledTimes(3)
  })

  it('aborts in-flight fetches and ignores results after dispose', async () => {
    let capturedSignal: AbortSignal | undefined
    const fetchBlob = vi.fn<ThumbnailServiceOptions['fetchBlob']>(
      (_url, signal) =>
        new Promise<Blob>((_resolve, reject) => {
          capturedSignal = signal
          signal.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const deps = createOptions({ fetchBlob })
    const service = new ThumbnailService(deps.options)
    const file = imageFile('d.png')
    const key = thumbnailKeyOf('s1', file)

    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(fetchBlob).toHaveBeenCalledTimes(1))
    service.dispose()
    expect(capturedSignal?.aborted).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(service.getSnapshot(key)).toEqual({ status: 'loading' })
  })

  it('cancels in-flight work after release and requests again later', async () => {
    const signals: AbortSignal[] = []
    const fetchBlob = vi.fn<ThumbnailServiceOptions['fetchBlob']>((_url, signal) => {
      signals.push(signal)
      if (signals.length === 1) {
        return new Promise<Blob>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')))
        })
      }
      return Promise.resolve(blobOf([4]))
    })
    const deps = createOptions({ fetchBlob })
    const service = new ThumbnailService(deps.options)
    const file = imageFile('e.png')
    const key = thumbnailKeyOf('s1', file)

    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(fetchBlob).toHaveBeenCalledTimes(1))
    service.release('s1', file)
    expect(signals[0]?.aborted).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(service.getSnapshot(key)).toEqual({ status: 'loading' })

    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(service.getSnapshot(key).status).toBe('ready'))
    expect(fetchBlob).toHaveBeenCalledTimes(2)
  })

  it('drops queued work when released and keeps ready thumbnails cached', async () => {
    const pending: Array<{ name: string; resolve: (value: Uint8Array | null) => void }> = []
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(
      (_sessionId, file) =>
        new Promise<Uint8Array | null>((resolve) => {
          pending.push({ name: file.name, resolve })
        }),
    )
    const deps = createOptions({
      getThumbnail,
      concurrency: 1,
      encodeDataUrl: () => 'data:thumb,x',
    })
    const service = new ThumbnailService(deps.options)
    const a = imageFile('a.png')
    const b = imageFile('b.png')
    const keyA = thumbnailKeyOf('s1', a)
    const keyB = thumbnailKeyOf('s1', b)

    service.ensure('s1', a, false)
    service.ensure('s1', b, false)
    expect(pending.map((entry) => entry.name)).toEqual(['a.png'])
    service.release('s1', b)

    pending[0]?.resolve(new Uint8Array([1]))
    await vi.waitFor(() => expect(service.getSnapshot(keyA).status).toBe('ready'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(getThumbnail).toHaveBeenCalledTimes(1)
    expect(service.getSnapshot(keyB)).toEqual({ status: 'loading' })

    service.release('s1', a)
    expect(service.getSnapshot(keyA)).toEqual({ status: 'ready', dataUrl: 'data:thumb,x' })
    service.ensure('s1', a, false)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(getThumbnail).toHaveBeenCalledTimes(1)

    service.ensure('s1', b, false)
    await vi.waitFor(() => expect(getThumbnail).toHaveBeenCalledTimes(2))
    pending[1]?.resolve(new Uint8Array([2]))
    await vi.waitFor(() => expect(service.getSnapshot(keyB).status).toBe('ready'))
  })

  it('allows a failed thumbnail to be requested again after its demand is released', async () => {
    let attempts = 0
    const fetchBlob = vi.fn<ThumbnailServiceOptions['fetchBlob']>(() => {
      attempts += 1
      if (attempts === 1) return Promise.reject(new Error('offline'))
      return Promise.resolve(blobOf([6]))
    })
    const deps = createOptions({ fetchBlob })
    const service = new ThumbnailService(deps.options)
    const file = imageFile('f.png')
    const key = thumbnailKeyOf('s1', file)

    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(service.getSnapshot(key)).toEqual({ status: 'failed' }))

    service.release('s1', file)
    service.ensure('s1', file, false)
    await vi.waitFor(() => expect(service.getSnapshot(key).status).toBe('ready'))
    expect(fetchBlob).toHaveBeenCalledTimes(2)
  })

  it('shares one default thumbnail service across viewer instances', () => {
    expect(getSharedThumbnailService()).toBe(getSharedThumbnailService())
  })
})
