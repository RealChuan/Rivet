import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReadHandle } from '../providers/types.js'
import { ImageCache, imageCacheKey } from './image-cache.js'
import {
  createImageProtocolHandler,
  parseImageRequest,
  type ImageProtocolSession,
} from './image-protocol.js'

let rootDir: string

beforeEach(async () => {
  rootDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rivet-image-protocol-'))
})

afterEach(async () => {
  await fs.promises.rm(rootDir, { recursive: true, force: true })
})

const IMAGE_URL = 'rivet-image://media/?session=s1&path=%2Fphotos%2Fa.png&v=100-5'

function request(url = IMAGE_URL, method = 'GET'): Request {
  return new Request(url, { method })
}

function streamOf(chunks: Uint8Array[]): {
  stream: ReadableStream<Uint8Array>
  close: () => void
} {
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | undefined
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller
      for (const chunk of chunks) controller.enqueue(chunk)
    },
  })
  return {
    stream,
    close: () => controllerRef?.close(),
  }
}

function createSession(options: {
  connectionId?: string
  isClosing?: boolean
  openRead: ImageProtocolSession['openRead']
}): ImageProtocolSession {
  return {
    connectionId: options.connectionId ?? 'conn-1',
    isClosing: () => options.isClosing ?? false,
    openRead: options.openRead,
  }
}

function handlerWith(session: ImageProtocolSession | undefined, cache: ImageCache) {
  return createImageProtocolHandler({
    cache,
    getSession: (sessionId) => (sessionId === 's1' ? session : undefined),
  })
}

describe('parseImageRequest', () => {
  it('parses valid rivet-image urls and rejects others', () => {
    expect(parseImageRequest(IMAGE_URL)).toEqual({
      sessionId: 's1',
      path: '/photos/a.png',
      version: '100-5',
    })
    expect(parseImageRequest('https://example.com/?session=s1&path=/a.png&v=1')).toBeNull()
    expect(parseImageRequest('rivet-image://media/?session=s1&path=/a.png')).toBeNull()
    expect(parseImageRequest('not a url')).toBeNull()
  })
})

describe('image protocol handler', () => {
  it('streams on cache miss, stores the original, then serves hits locally', async () => {
    const cache = new ImageCache(rootDir)
    const source = streamOf([new Uint8Array([1, 2]), new Uint8Array([3, 4, 5])])
    const openRead = vi.fn<ImageProtocolSession['openRead']>((): Promise<ReadHandle> => {
      const handle: ReadHandle = {
        stream: source.stream,
        close: vi.fn<ReadHandle['close']>(() => Promise.resolve()),
      }
      queueMicrotask(() => source.close())
      return Promise.resolve(handle)
    })
    const handler = handlerWith(createSession({ openRead }), cache)

    const first = await handler(request())
    expect(first.status).toBe(200)
    expect(first.headers.get('content-type')).toBe('image/png')
    expect(first.headers.get('cache-control')).toBe('no-store')
    expect(first.headers.get('access-control-allow-origin')).toBe('*')
    expect(first.headers.get('x-rivet-cache')).toBe('miss')
    expect(Array.from(new Uint8Array(await first.arrayBuffer()))).toEqual([1, 2, 3, 4, 5])
    expect(openRead).toHaveBeenCalledTimes(1)
    expect(openRead).toHaveBeenCalledWith('/photos/a.png', expect.anything())

    const key = imageCacheKey('conn-1', '/photos/a.png', '100-5')
    const cachedPath = await cache.findOriginal(key)
    expect(cachedPath).toBeTruthy()
    expect(Array.from(await fs.promises.readFile(cachedPath ?? ''))).toEqual([1, 2, 3, 4, 5])

    const second = await handler(request())
    expect(second.status).toBe(200)
    expect(second.headers.get('x-rivet-cache')).toBe('hit')
    expect(second.headers.get('content-length')).toBe('5')
    expect(Array.from(new Uint8Array(await second.arrayBuffer()))).toEqual([1, 2, 3, 4, 5])
    expect(openRead).toHaveBeenCalledTimes(1)
  })

  it('coalesces concurrent requests for the same key', async () => {
    const cache = new ImageCache(rootDir)
    let sourceController: ReadableStreamDefaultController<Uint8Array> | undefined
    let openReadCount = 0
    let releaseFirstChunk: (() => void) | undefined
    const firstChunkGate = new Promise<void>((resolve) => {
      releaseFirstChunk = resolve
    })
    const openRead = vi.fn<ImageProtocolSession['openRead']>((): Promise<ReadHandle> => {
      openReadCount += 1
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          sourceController = controller
          await firstChunkGate
          controller.enqueue(new Uint8Array([7, 8, 9]))
          controller.close()
        },
      })
      return Promise.resolve({ stream, close: vi.fn<ReadHandle['close']>(() => Promise.resolve()) })
    })
    const handler = handlerWith(createSession({ openRead }), cache)

    const firstPromise = handler(request())
    await vi.waitFor(() => expect(openReadCount).toBe(1))
    const first = await firstPromise
    const secondPromise = handler(request())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(openReadCount).toBe(1)
    const firstBodyPromise = first.arrayBuffer()
    releaseFirstChunk?.()

    const [firstBody, second] = await Promise.all([firstBodyPromise, secondPromise])
    expect(Array.from(new Uint8Array(firstBody))).toEqual([7, 8, 9])
    expect(Array.from(new Uint8Array(await second.arrayBuffer()))).toEqual([7, 8, 9])
    expect(second.headers.get('x-rivet-cache')).toBe('hit')
    expect(openReadCount).toBe(1)
    expect(sourceController).toBeDefined()
  })

  it('closes the read handle and removes temp files when the client cancels', async () => {
    const cache = new ImageCache(rootDir)
    const close = vi.fn<ReadHandle['close']>(() => Promise.resolve())
    const source = streamOf([new Uint8Array([1, 2, 3])])
    const openRead = vi.fn<ImageProtocolSession['openRead']>(() =>
      Promise.resolve({ stream: source.stream, close }),
    )
    const handler = handlerWith(createSession({ openRead }), cache)

    const response = await handler(request())
    const reader = response.body?.getReader()
    expect(reader).toBeDefined()
    const chunk = await reader?.read()
    expect(Array.from(chunk?.value ?? [])).toEqual([1, 2, 3])
    await reader?.cancel()

    await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1))
    const key = imageCacheKey('conn-1', '/photos/a.png', '100-5')
    expect(await cache.findOriginal(key)).toBeNull()
    const leftovers = (await fs.promises.readdir(path.join(rootDir, 'originals'))).filter((name) =>
      name.endsWith('.tmp'),
    )
    expect(leftovers).toEqual([])
  })

  it('rejects unsupported methods, bad requests, sessions and paths', async () => {
    const cache = new ImageCache(rootDir)
    const openRead = vi.fn<ImageProtocolSession['openRead']>(() =>
      Promise.reject(new Error('should not open')),
    )
    const handler = handlerWith(createSession({ openRead }), cache)

    expect((await handler(request(IMAGE_URL, 'POST'))).status).toBe(405)
    expect((await handler(request('rivet-image://media/?session=s1'))).status).toBe(400)
    expect((await handler(request('https://example.com/image'))).status).toBe(400)
    expect(
      (await handler(request('rivet-image://media/?session=missing&path=/a.png&v=1'))).status,
    ).toBe(404)
    expect(
      (await handler(request('rivet-image://media/?session=s1&path=%2F..%2Fsecret.png&v=1-1')))
        .status,
    ).toBe(400)
    expect(
      (await handler(request('rivet-image://media/?session=s1&path=%2Fnotes.txt&v=1-1'))).status,
    ).toBe(415)
    expect(openRead).not.toHaveBeenCalled()

    const closingHandler = handlerWith(createSession({ isClosing: true, openRead }), cache)
    expect((await closingHandler(request())).status).toBe(410)
  })

  it('returns 502 when opening the remote stream fails', async () => {
    const cache = new ImageCache(rootDir)
    const openRead = vi.fn<ImageProtocolSession['openRead']>(() =>
      Promise.reject(new Error('remote failed')),
    )
    const handler = handlerWith(createSession({ openRead }), cache)

    const response = await handler(request())
    expect(response.status).toBe(502)
  })
})
