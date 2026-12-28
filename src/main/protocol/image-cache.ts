import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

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
}

export function imageCacheKey(connectionId: string, remotePath: string, version: string): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([connectionId, remotePath, version]))
    .digest('hex')
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

/**
 * 图片磁盘缓存：originals/ 存原文件字节，thumbs/ 存渲染层生成的缩略图。
 * 所有写入走同目录临时文件 + rename；不设自动容量上限，由用户在设置中手动清空。
 */
export class ImageCache {
  private readonly originalsDir: string
  private readonly thumbsDir: string
  private readonly entries = new Map<string, CacheEntry>()
  private initPromise: Promise<void> | undefined

  constructor(rootDir: string) {
    this.originalsDir = path.join(rootDir, 'originals')
    this.thumbsDir = path.join(rootDir, 'thumbs')
  }

  async initialize(): Promise<void> {
    await this.ensureInitialized()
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
          this.registerEntry('original', key, finalPath, stat.size)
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
    this.registerEntry('thumb', key, finalPath, data.byteLength)
  }

  async getSize(): Promise<number> {
    await this.ensureInitialized()
    let total = 0
    for (const entry of this.entries.values()) total += entry.size
    return total
  }

  /** 删除能删除的全部缓存文件，返回实际释放字节；被占用文件留在索引中供下次重试。 */
  async clear(): Promise<number> {
    await this.ensureInitialized()
    let freed = 0
    for (const [id, entry] of [...this.entries]) {
      try {
        await fs.promises.unlink(entry.filePath)
        freed += entry.size
        this.entries.delete(id)
      } catch (error) {
        if (isNotFound(error)) this.entries.delete(id)
      }
    }
    return freed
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

  private registerEntry(kind: CacheKind, key: string, filePath: string, size: number): void {
    this.entries.set(this.entryId(kind, key), {
      id: this.entryId(kind, key),
      kind,
      key,
      filePath,
      size,
    })
  }

  private async ensureInitialized(): Promise<void> {
    this.initPromise ??= this.initializeInternal()
    await this.initPromise
  }

  private async initializeInternal(): Promise<void> {
    await fs.promises.mkdir(this.originalsDir, { recursive: true })
    await fs.promises.mkdir(this.thumbsDir, { recursive: true })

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
          this.registerEntry(kind, key, filePath, stat.size)
        } catch {
          // 扫描阶段单个条目损坏时忽略，后续按缓存未命中处理。
        }
      }
    }

    await scan(this.originalsDir, 'original', '.bin')
    await scan(this.thumbsDir, 'thumb', '.webp')
  }
}
