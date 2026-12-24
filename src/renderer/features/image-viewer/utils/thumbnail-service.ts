import type { FileInfo } from '@shared/types/index.js'
import {
  IMAGE_MEMORY_CACHE_MAX_BYTES,
  IMAGE_MEMORY_CACHE_MAX_ENTRIES,
  IMAGE_THUMBNAIL_CONCURRENCY,
} from '@shared/constants/image.js'
import { imageVersionOf } from '@shared/utils/index.js'
import { imageApi } from '../../../api/image.js'
import { generateThumbnail } from './thumbnail-generator.js'

export type ThumbnailSnapshot =
  { status: 'loading' } | { status: 'ready'; dataUrl: string } | { status: 'failed' }

export interface ThumbnailServiceOptions {
  getThumbnail: (sessionId: string, file: FileInfo) => Promise<Uint8Array | null>
  putThumbnail: (sessionId: string, file: FileInfo, data: Uint8Array) => Promise<void>
  sourceUrl: (sessionId: string, file: FileInfo) => string
  generate: (blob: Blob) => Promise<Blob>
  fetchBlob: (url: string, signal: AbortSignal) => Promise<Blob>
  encodeDataUrl: (bytes: Uint8Array, mime: string) => string
  maxBytes?: number
  maxEntries?: number
  concurrency?: number
}

const LOADING_SNAPSHOT: ThumbnailSnapshot = { status: 'loading' }
const FAILED_SNAPSHOT: ThumbnailSnapshot = { status: 'failed' }

export function thumbnailKeyOf(
  sessionId: string,
  file: Pick<FileInfo, 'absolutePath' | 'modifyTime' | 'size'>,
): string {
  return `${sessionId}|${file.absolutePath}|${imageVersionOf(file)}`
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${encodeBase64(bytes)}`
}

async function fetchBlob(url: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Image request failed with status ${response.status}`)
  return response.blob()
}

interface QueuedFile {
  sessionId: string
  file: FileInfo
}

interface MemoryEntry {
  dataUrl: string
  bytes: number
}

/**
 * 缩略图调度 + 内存 LRU 缓存。
 * 磁盘命中直接转 data URL；未命中则取原图生成、回写磁盘并写入内存。
 */
export class ThumbnailService {
  private readonly options: ThumbnailServiceOptions
  private readonly maxBytes: number
  private readonly maxEntries: number
  private readonly concurrency: number
  private readonly snapshots = new Map<string, ThumbnailSnapshot>()
  private readonly files = new Map<string, QueuedFile>()
  private readonly memory = new Map<string, MemoryEntry>()
  private readonly requested = new Set<string>()
  private readonly failed = new Set<string>()
  private readonly queued = new Set<string>()
  private readonly highPriority = new Set<string>()
  private readonly inflight = new Map<string, AbortController>()
  private readonly listeners = new Set<() => void>()
  private queue: string[] = []
  private totalBytes = 0
  private active = 0
  private generation = 0

  constructor(options: ThumbnailServiceOptions) {
    this.options = options
    this.maxBytes = options.maxBytes ?? IMAGE_MEMORY_CACHE_MAX_BYTES
    this.maxEntries = options.maxEntries ?? IMAGE_MEMORY_CACHE_MAX_ENTRIES
    this.concurrency = options.concurrency ?? IMAGE_THUMBNAIL_CONCURRENCY
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (key: string): ThumbnailSnapshot => {
    return this.snapshots.get(key) ?? LOADING_SNAPSHOT
  }

  ensure(sessionId: string, file: FileInfo, highPriority: boolean): void {
    const key = thumbnailKeyOf(sessionId, file)
    if (this.failed.has(key)) return

    const cached = this.memory.get(key)
    if (cached) {
      this.memory.delete(key)
      this.memory.set(key, cached)
      if (highPriority) this.highPriority.add(key)
      return
    }
    if (this.inflight.has(key) || this.queued.has(key)) {
      if (highPriority) this.highPriority.add(key)
      return
    }
    if (this.requested.has(key) && !highPriority) return

    this.requested.add(key)
    this.files.set(key, { sessionId, file })
    if (highPriority) this.highPriority.add(key)
    if (this.snapshots.get(key) !== LOADING_SNAPSHOT) this.setSnapshot(key, LOADING_SNAPSHOT)
    this.queued.add(key)
    this.queue.push(key)
    this.pump()
  }

  /**
   * 取消当前所有任务并清空状态；不永久禁用服务，React StrictMode 重放 effect 后可重新入队。
   */
  dispose(): void {
    this.generation += 1
    for (const controller of this.inflight.values()) controller.abort()
    this.inflight.clear()
    this.queue = []
    this.queued.clear()
    this.highPriority.clear()
    this.memory.clear()
    this.totalBytes = 0
    this.listeners.clear()
    this.requested.clear()
    this.failed.clear()
    this.files.clear()
    this.snapshots.clear()
    this.active = 0
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }

  private setSnapshot(key: string, snapshot: ThumbnailSnapshot): void {
    if (this.snapshots.get(key) === snapshot) return
    this.snapshots.set(key, snapshot)
    this.emit()
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length > 0) {
      let index = this.queue.findIndex((key) => this.highPriority.has(key))
      if (index === -1) index = 0
      const [key] = this.queue.splice(index, 1)
      if (!key) break
      this.queued.delete(key)
      this.active += 1
      const generation = this.generation
      void this.runJob(key, generation).finally(() => {
        if (generation !== this.generation) return
        this.active -= 1
        this.pump()
      })
    }
  }

  private async runJob(key: string, generation: number): Promise<void> {
    const entry = this.files.get(key)
    if (!entry || generation !== this.generation) return
    const controller = new AbortController()
    this.inflight.set(key, controller)
    const isStale = (): boolean => controller.signal.aborted || generation !== this.generation

    try {
      const cachedBytes = await this.options.getThumbnail(entry.sessionId, entry.file)
      if (isStale()) return

      let dataUrl: string
      if (cachedBytes) {
        dataUrl = this.options.encodeDataUrl(cachedBytes, 'image/webp')
      } else {
        const blob = await this.options.fetchBlob(
          this.options.sourceUrl(entry.sessionId, entry.file),
          controller.signal,
        )
        if (isStale()) return
        const generated = await this.options.generate(blob)
        if (isStale()) return
        const buffer = await generated.arrayBuffer()
        const output = new Uint8Array(buffer)
        dataUrl = this.options.encodeDataUrl(output, generated.type || 'image/webp')
        try {
          await this.options.putThumbnail(entry.sessionId, entry.file, output)
        } catch {
          // 缩略图落盘失败不影响本次显示。
        }
      }

      if (isStale()) return
      this.putMemory(key, dataUrl)
    } catch {
      if (isStale()) return
      this.failed.add(key)
      this.setSnapshot(key, FAILED_SNAPSHOT)
    } finally {
      if (this.inflight.get(key) === controller) this.inflight.delete(key)
    }
  }

  private putMemory(key: string, dataUrl: string): void {
    const existing = this.memory.get(key)
    if (existing) this.totalBytes -= existing.bytes
    this.memory.delete(key)
    const bytes = dataUrl.length
    this.memory.set(key, { dataUrl, bytes })
    this.totalBytes += bytes
    this.setSnapshot(key, { status: 'ready', dataUrl })

    while (
      this.memory.size > 1 &&
      (this.totalBytes > this.maxBytes || this.memory.size > this.maxEntries)
    ) {
      const oldest = this.memory.keys().next()
      if (oldest.done) break
      const oldestKey = oldest.value
      const entry = this.memory.get(oldestKey)
      if (entry) this.totalBytes -= entry.bytes
      this.memory.delete(oldestKey)
      this.setSnapshot(oldestKey, LOADING_SNAPSHOT)
    }
  }
}

export function createThumbnailService(): ThumbnailService {
  return new ThumbnailService({
    getThumbnail: imageApi.getThumbnail,
    putThumbnail: imageApi.putThumbnail,
    sourceUrl: (sessionId, file) => imageApi.sourceUrl(sessionId, file),
    generate: generateThumbnail,
    fetchBlob,
    encodeDataUrl: bytesToDataUrl,
  })
}
