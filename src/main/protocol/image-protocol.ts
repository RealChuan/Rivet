import fs from 'node:fs'
import { IMAGE_PROTOCOL_HOST, IMAGE_PROTOCOL_SCHEME } from '@shared/constants/image.js'
import { sanitizePath, imageMimeTypeOf } from '@shared/utils/index.js'
import type { ReadHandle } from '../providers/types.js'
import { imageCacheKey, type ImageCache, type OriginalWriter } from './image-cache.js'

export interface ImageProtocolSession {
  readonly connectionId: string
  isClosing(): boolean
  openRead(path: string, opts: { signal?: AbortSignal }): Promise<ReadHandle>
}

export interface ImageProtocolOptions {
  cache: ImageCache
  getSession: (sessionId: string) => ImageProtocolSession | undefined
  onError?: (message: string, error?: unknown) => void
}

export type ImageRequestHandler = (request: Request) => Promise<Response>

export interface ParsedImageRequest {
  sessionId: string
  path: string
  version: string
}

const READ_CHUNK_SIZE = 64 * 1024

export function parseImageRequest(url: string): ParsedImageRequest | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== `${IMAGE_PROTOCOL_SCHEME}:` || parsed.host !== IMAGE_PROTOCOL_HOST) {
    return null
  }
  const sessionId = parsed.searchParams.get('session')
  const remotePath = parsed.searchParams.get('path')
  const version = parsed.searchParams.get('v')
  if (!sessionId || !remotePath || !version) return null
  return { sessionId, path: remotePath, version }
}

function errorResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    },
  })
}

function imageHeaders(mime: string, cacheState: 'hit' | 'miss', size?: number): Headers {
  const headers = new Headers({
    'Content-Type': mime,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-Rivet-Cache': cacheState,
  })
  if (size !== undefined) headers.set('Content-Length', String(size))
  return headers
}

async function serveCachedFile(filePath: string, mime: string): Promise<Response> {
  let handle: fs.promises.FileHandle
  try {
    handle = await fs.promises.open(filePath, 'r')
  } catch {
    return errorResponse(404, 'Cached image not found')
  }
  const stat = await handle.stat().catch(() => null)
  if (!stat) {
    await handle.close().catch(() => undefined)
    return errorResponse(500, 'Failed to stat cached image')
  }

  let closed = false
  const close = async (): Promise<void> => {
    if (closed) return
    closed = true
    await handle.close().catch(() => undefined)
  }

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller): Promise<void> {
      try {
        const buffer = new Uint8Array(READ_CHUNK_SIZE)
        const { bytesRead } = await handle.read(buffer, 0, buffer.byteLength, null)
        if (bytesRead === 0) {
          await close()
          controller.close()
          return
        }
        controller.enqueue(bytesRead === buffer.byteLength ? buffer : buffer.subarray(0, bytesRead))
      } catch (error) {
        await close()
        controller.error(error instanceof Error ? error : new Error('Failed to read cached image'))
      }
    },
    cancel: async (): Promise<void> => {
      await close()
    },
  })

  return new Response(stream, { status: 200, headers: imageHeaders(mime, 'hit', stat.size) })
}

export function createImageProtocolHandler(options: ImageProtocolOptions): ImageRequestHandler {
  const { cache, getSession, onError } = options
  const inflight = new Map<string, Promise<void>>()

  const report = (message: string, error?: unknown): void => {
    onError?.(message, error)
  }

  const streamFromRemote = async (
    session: ImageProtocolSession,
    remotePath: string,
    key: string,
    mime: string,
    signal: AbortSignal,
  ): Promise<Response> => {
    let readHandle: ReadHandle
    try {
      readHandle = await session.openRead(remotePath, { signal })
    } catch (error) {
      report('Failed to open remote image stream', error)
      return errorResponse(502, 'Failed to open remote image')
    }

    let writer: OriginalWriter | null = null
    try {
      writer = await cache.prepareOriginalWrite(key)
    } catch (error) {
      report('Failed to prepare image cache write; streaming without cache', error)
    }

    let reader: ReadableStreamDefaultReader<Uint8Array>
    try {
      reader = readHandle.stream.getReader()
    } catch (error) {
      report('Failed to acquire image stream reader', error)
      if (writer) await writer.abort().catch(() => undefined)
      await readHandle.close().catch(() => undefined)
      return errorResponse(502, 'Failed to read remote image')
    }

    let resolveInflight: () => void = () => undefined
    const donePromise = new Promise<void>((resolve) => {
      resolveInflight = resolve
    })
    inflight.set(key, donePromise)

    let finished = false
    let cacheFailed = false

    const finishInflight = (): void => {
      if (inflight.get(key) === donePromise) inflight.delete(key)
      resolveInflight()
    }

    const closeHandle = async (): Promise<void> => {
      await readHandle.close().catch(() => undefined)
    }

    const abortWriter = async (): Promise<void> => {
      cacheFailed = true
      if (writer) await writer.abort().catch(() => undefined)
    }

    const teardown = async (): Promise<void> => {
      if (finished) return
      finished = true
      signal.removeEventListener('abort', onAbort)
      await reader.cancel().catch(() => undefined)
      if (writer && !cacheFailed) await writer.abort().catch(() => undefined)
      await closeHandle()
      finishInflight()
    }

    function onAbort(): void {
      void teardown()
    }

    if (signal.aborted) {
      await teardown()
      return errorResponse(502, 'Image request aborted')
    }
    signal.addEventListener('abort', onAbort, { once: true })

    const stream = new ReadableStream<Uint8Array>({
      async pull(controller): Promise<void> {
        try {
          const { done, value } = await reader.read()
          if (done) {
            finished = true
            signal.removeEventListener('abort', onAbort)
            if (writer && !cacheFailed) {
              try {
                await writer.commit()
              } catch (error) {
                report('Failed to commit image cache entry', error)
                cacheFailed = true
              }
            }
            await closeHandle()
            finishInflight()
            controller.close()
            return
          }
          if (!value) return
          if (writer && !cacheFailed) {
            try {
              await writer.write(value)
            } catch (error) {
              report('Failed to write image cache chunk', error)
              await abortWriter()
            }
          }
          controller.enqueue(value)
        } catch (error) {
          if (!finished) {
            finished = true
            signal.removeEventListener('abort', onAbort)
            report('Remote image stream failed', error)
            await abortWriter()
            await closeHandle()
            finishInflight()
          }
          controller.error(error instanceof Error ? error : new Error('Image stream failed'))
        }
      },
      cancel: async (): Promise<void> => {
        await teardown()
      },
    })

    return new Response(stream, { status: 200, headers: imageHeaders(mime, 'miss') })
  }

  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET') return errorResponse(405, 'Method not allowed')
    const parsed = parseImageRequest(request.url)
    if (!parsed) return errorResponse(400, 'Bad image request')

    const session = getSession(parsed.sessionId)
    if (!session) return errorResponse(404, 'Session not found')
    if (session.isClosing()) return errorResponse(410, 'Session closing')

    let safePath: string
    try {
      safePath = sanitizePath(parsed.path)
    } catch {
      return errorResponse(400, 'Invalid image path')
    }
    const mime = imageMimeTypeOf(safePath)
    if (!mime) return errorResponse(415, 'Unsupported image type')

    const key = imageCacheKey(session.connectionId, safePath, parsed.version)
    const cached = await cache.findOriginal(key)
    if (cached) return serveCachedFile(cached, mime)

    const pending = inflight.get(key)
    if (pending) {
      await pending.catch(() => undefined)
      const afterWait = await cache.findOriginal(key)
      if (afterWait) return serveCachedFile(afterWait, mime)
    }

    return streamFromRemote(session, safePath, key, mime, request.signal)
  }
}
