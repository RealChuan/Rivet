import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { IMAGE_DISK_CACHE_MAX_BYTES } from '@shared/constants/image.js'

export interface ImageCacheOptions {
  maxBytes?: number
}

export interface OriginalWriter {
  write(chunk: Uint8Array): Promise<void>
  commit(): Promise<void>
  abort(): Promise<void>
}

type CacheKind = 'original' | 'thumb'

interface CacheEntry {
  id: string
  kind: CacheKind
  key: string
  filePath: string
  size: number
  lastUsed: number
}

export function imageCacheKey(connectionId: string, remotePath: string, version: string): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([connectionId, remotePath, version]))
    .digest('hex')
}

/**
 * 图片磁盘缓存：originals/ 存原文件字节，thumbs/ 存渲染层生成的缩略图。
 * 所有写入走同目录临时文件 + rename；按总字节预算做 LRU，当前查看的原图可被 pin 住。
 */
export class ImageCache {
  private readonly originalsDir: string
  private readonly thumbsDir: string
  private readonly maxBytes: number
  private readonly entries = new Map<string, CacheEntry>()
  private initPromise: Promise<void> | undefined
  private pruneQueue: Promise<void> = Promise.resolve()
  private pinned: string | null = null
  private clock = 0

  constructor(rootDir: string, options: ImageCacheOptions = {}) {
    this.originalsDir = path.join(rootDir, 'originals')
    this.thumbsDir = path.join(rootDir, 'thumbs')
    this.maxBytes = options.maxBytes ?? IMAGE_DISK_CACHE_MAX_BYTES
  }

  async initialize(): Promise<void> {
    await this.ensureInitialized()
  }

  setPinnedKey(key: string | null): void {
    this.pinned = key
  }

  get pinnedKey(): string | null {
    return this.pinned
  }

  async findOriginal(key: string): Promise<string | null> {
    await this.ensureInitialized()
    const entry = this.entries.get(this.entryId('original', key))
    if (!entry) return null
    try {
      await fs.promises.access(entry.filePath)
    } catch {
      this.entries.delete(this.entryId(entry.kind, entry.key))
      return null
    }
    await this.touch(entry)
    return entry.filePath
  }

  async prepareOriginalWrite(key: string): Promise<OriginalWriter> {
    await this.ensureInitialized()
    const tempPath = this.tempPath(this.originalsDir, key)
    const handle = await fs.promises.open(tempPath, 'w')
    let closed = false
    let finished = false

    const closeHandle = async (): Promise<void> => {
      if (closed) return
      closed = true
      await handle.close()
    }

    return {
      write: async (chunk: Uint8Array): Promise<void> => {
        if (finished) throw new Error('original writer is already finished')
        let offset = 0
        while (offset < chunk.byteLength) {
          const { bytesWritten } = await handle.write(chunk, offset, chunk.byteLength - offset)
          offset += bytesWritten
        }
      },
      commit: async (): Promise<void> => {
        if (finished) return
        finished = true
        try {
          await closeHandle()
          const finalPath = this.originalPath(key)
          await fs.promises.rename(tempPath, finalPath)
          const stat = await fs.promises.stat(finalPath)
          await this.registerEntry('original', key, finalPath, stat.size)
          await this.enqueuePrune()
        } catch (error) {
          await closeHandle().catch(() => undefined)
          await fs.promises.unlink(tempPath).catch(() => undefined)
          throw error
        }
      },
      abort: async (): Promise<void> => {
        if (finished) return
        finished = true
        await closeHandle().catch(() => undefined)
        await fs.promises.unlink(tempPath).catch(() => undefined)
      },
    }
  }

  async getThumbnail(key: string): Promise<Uint8Array | null> {
    await this.ensureInitialized()
    const entry = this.entries.get(this.entryId('thumb', key))
    if (!entry) return null
    try {
      const data = await fs.promises.readFile(entry.filePath)
      await this.touch(entry)
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    } catch {
      this.entries.delete(this.entryId(entry.kind, entry.key))
      return null
    }
  }

  async putThumbnail(key: string, data: Uint8Array): Promise<void> {
    await this.ensureInitialized()
    const tempPath = this.tempPath(this.thumbsDir, key)
    const finalPath = this.thumbPath(key)
    try {
      await fs.promises.writeFile(tempPath, data)
      await fs.promises.rename(tempPath, finalPath)
    } catch (error) {
      await fs.promises.unlink(tempPath).catch(() => undefined)
      throw error
    }
    await this.registerEntry('thumb', key, finalPath, data.byteLength)
    await this.enqueuePrune()
  }

  private entryId(kind: CacheKind, key: string): string {
    return `${kind}:${key}`
  }

  private originalPath(key: string): string {
    return path.join(this.originalsDir, `${key}.bin`)
  }

  private thumbPath(key: string): string {
    return path.join(this.thumbsDir, `${key}.webp`)
  }

  private tempPath(dir: string, key: string): string {
    return path.join(dir, `.${key}.${crypto.randomUUID()}.tmp`)
  }

  private async registerEntry(
    kind: CacheKind,
    key: string,
    filePath: string,
    size: number,
  ): Promise<void> {
    const id = this.entryId(kind, key)
    this.clock += 1
    const entry: CacheEntry = {
      id,
      kind,
      key,
      filePath,
      size,
      lastUsed: this.clock,
    }
    this.entries.set(id, entry)
    await fs.promises.utimes(filePath, new Date(), new Date()).catch(() => undefined)
  }

  private async touch(entry: CacheEntry): Promise<void> {
    this.clock += 1
    entry.lastUsed = this.clock
    await fs.promises.utimes(entry.filePath, new Date(), new Date()).catch(() => undefined)
  }

  private async ensureInitialized(): Promise<void> {
    this.initPromise ??= this.initializeInternal()
    await this.initPromise
  }

  private async initializeInternal(): Promise<void> {
    await fs.promises.mkdir(this.originalsDir, { recursive: true })
    await fs.promises.mkdir(this.thumbsDir, { recursive: true })
    let maxMtime = 0

    const scan = async (dir: string, kind: CacheKind, suffix: string): Promise<void> => {
      const names = await fs.promises.readdir(dir)
      for (const name of names) {
        const filePath = path.join(dir, name)
        if (name.startsWith('.') && name.endsWith('.tmp')) {
          await fs.promises.unlink(filePath).catch(() => undefined)
          continue
        }
        if (!name.endsWith(suffix)) continue
        try {
          const stat = await fs.promises.stat(filePath)
          if (!stat.isFile()) continue
          const key = name.slice(0, -suffix.length)
          maxMtime = Math.max(maxMtime, stat.mtimeMs)
          this.entries.set(this.entryId(kind, key), {
            id: this.entryId(kind, key),
            kind,
            key,
            filePath,
            size: stat.size,
            lastUsed: stat.mtimeMs,
          })
        } catch {
          // 扫描阶段单个条目损坏时忽略，后续按缓存未命中处理。
        }
      }
    }

    await scan(this.originalsDir, 'original', '.bin')
    await scan(this.thumbsDir, 'thumb', '.webp')
    this.clock = Math.max(this.clock, maxMtime)
  }

  private enqueuePrune(): Promise<void> {
    const next = this.pruneQueue.then(() => this.pruneInternal()).catch(() => undefined)
    this.pruneQueue = next
    return next
  }

  private async pruneInternal(): Promise<void> {
    let total = 0
    for (const entry of this.entries.values()) total += entry.size
    if (total <= this.maxBytes) return

    const candidates = [...this.entries.values()]
      .filter((entry) => !(entry.kind === 'original' && entry.key === this.pinned))
      .sort((a, b) => a.lastUsed - b.lastUsed)

    for (const candidate of candidates) {
      if (total <= this.maxBytes || this.entries.size <= 1) break
      try {
        await fs.promises.unlink(candidate.filePath)
      } catch {
        // 文件可能已被外部移除，仍从索引中删除。
      }
      this.entries.delete(this.entryId(candidate.kind, candidate.key))
      total -= candidate.size
    }
  }
}
