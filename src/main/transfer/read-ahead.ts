import { Readable } from 'node:stream'

/**
 * 本地读预取：一次性发出多个 read，远端的写窗口才喂得满。
 * 串行读只能一块一块喂，每块都要等一圈事件循环，实测上传被卡在 ~220MB/s，
 * 而预取 32 × 64KB 后与 fastPut 的「先发读、再按完成补位」同形。
 */
export interface LocalReadHandle {
  read(buffer: Buffer, offset: number, length: number, position: number): Promise<number>
  close(): Promise<void>
}

export interface ReadAheadOptions {
  /** 起始偏移，用于续传。 */
  start?: number
  /** 单块大小，默认 64KB。 */
  chunkSize?: number
  /** 在途读数量，默认 32（与写入窗口 32 × 64KB ≈ 2MB 对齐）。 */
  concurrency?: number
}

const DEFAULT_CHUNK_SIZE = 64 * 1024
const DEFAULT_CONCURRENCY = 32

class ReadAheadStream extends Readable {
  private readonly open: () => Promise<LocalReadHandle>
  private readonly chunkSize: number
  private readonly concurrency: number
  private readonly chunks = new Map<number, Buffer>()
  private handle: LocalReadHandle | undefined
  private ready = false
  private nextOffset: number
  private emitOffset: number
  private inflight = 0
  private eof = false
  private handleClosed = false

  constructor(open: () => Promise<LocalReadHandle>, options: ReadAheadOptions) {
    const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE
    super({ highWaterMark: chunkSize * 2 })
    this.open = open
    this.chunkSize = chunkSize
    this.concurrency = options.concurrency ?? DEFAULT_CONCURRENCY
    this.nextOffset = options.start ?? 0
    this.emitOffset = this.nextOffset
  }

  override _read(): void {
    if (!this.ready) {
      void this.ensureReady()
      return
    }
    this.pump()
    this.drain()
  }

  override _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
    this.chunks.clear()
    this.eof = true
    this.closeHandle().then(
      () => callback(error),
      (closeError: unknown) =>
        callback(
          error ??
            (closeError instanceof Error ? closeError : new Error('close local file failed')),
        ),
    )
  }

  private async ensureReady(): Promise<void> {
    try {
      const handle = await this.open()
      if (this.destroyed) {
        await handle.close().catch(() => {})
        return
      }
      this.handle = handle
      this.ready = true
      this.pump()
      this.drain()
    } catch (error) {
      this.destroy(error instanceof Error ? error : new Error('open local file failed'))
    }
  }

  private pump(): void {
    if (this.handle === undefined) return
    const handle = this.handle
    while (!this.eof && this.inflight < this.concurrency && this.chunks.size < this.concurrency) {
      const offset = this.nextOffset
      this.nextOffset += this.chunkSize
      this.inflight += 1
      void this.readSlot(handle, offset).then(
        (data) => {
          this.inflight -= 1
          if (this.destroyed) return
          if (data.length === 0) this.eof = true
          else this.chunks.set(offset, data)
          this.drain()
          this.pump()
        },
        (error: unknown) => {
          this.inflight -= 1
          this.destroy(error instanceof Error ? error : new Error('read local file failed'))
        },
      )
    }
  }

  /** 短读要接着读完这一槽，否则后续槽的偏移会对不上。 */
  private async readSlot(handle: LocalReadHandle, offset: number): Promise<Buffer> {
    const buffer = Buffer.allocUnsafe(this.chunkSize)
    let filled = 0
    while (filled < this.chunkSize) {
      const bytesRead = await handle.read(buffer, filled, this.chunkSize - filled, offset + filled)
      if (bytesRead <= 0) break
      filled += bytesRead
    }
    return filled === this.chunkSize ? buffer : buffer.subarray(0, filled)
  }

  private drain(): void {
    for (;;) {
      const chunk = this.chunks.get(this.emitOffset)
      if (chunk === undefined) break
      this.chunks.delete(this.emitOffset)
      this.emitOffset += chunk.length
      if (!this.push(chunk)) return
    }
    if (this.eof && this.inflight === 0 && this.chunks.size === 0) this.push(null)
  }

  private closeHandle(): Promise<void> {
    if (this.handleClosed) return Promise.resolve()
    this.handleClosed = true
    const handle = this.handle
    if (handle === undefined) return Promise.resolve()
    return handle.close()
  }
}

/**
 * 按顺序输出本地文件内容，但内部并发预读。
 * `open` 延迟到第一次读取时才调用，打开失败经流错误上报。
 */
export function createReadAheadSource(
  open: () => Promise<LocalReadHandle>,
  options: ReadAheadOptions = {},
): Readable {
  return new ReadAheadStream(open, options)
}
