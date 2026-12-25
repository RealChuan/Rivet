import { Readable, Writable } from 'node:stream'

/**
 * ssh2 的 createReadStream/createWriteStream 每次只发一个 SFTP 请求，
 * 吞吐被「单请求往返」锁死（实测局域网 64KB 分块只有 1.4MB/s，fastGet 能到 90MB/s）。
 * 这里自己维护在途请求：64KB × 32 ≈ 2MB，与 fastGet/fastPut 的默认窗口同量级。
 */
const CHUNK_SIZE = 64 * 1024
const CONCURRENCY = 32

type SftpCallback<T> = (error: Error | null | undefined, result: T) => void

export interface SftpReadPort {
  read(
    handle: Buffer,
    buffer: Buffer,
    offset: number,
    length: number,
    position: number,
    callback: SftpCallback<number>,
  ): void
  close(handle: Buffer, callback: (error?: Error | null) => void): void
}

export interface SftpWritePort {
  write(
    handle: Buffer,
    buffer: Buffer,
    offset: number,
    length: number,
    position: number,
    callback: (error?: Error | null) => void,
  ): void
  close(handle: Buffer, callback: (error?: Error | null) => void): void
}

/** 顺序读出但允许乱序完成：按偏移收进 map，头部连续时才 push。 */
class PipelinedReadStream extends Readable {
  private readonly sftp: SftpReadPort
  private readonly handle: Buffer
  private readonly chunks = new Map<number, Buffer>()
  private nextOffset: number
  private emitOffset: number
  private inflight = 0
  private eof = false
  private handleClosed = false

  constructor(sftp: SftpReadPort, handle: Buffer, start: number) {
    super({ highWaterMark: CHUNK_SIZE * 2 })
    this.sftp = sftp
    this.handle = handle
    this.nextOffset = start
    this.emitOffset = start
  }

  override _read(): void {
    this.pump()
    this.drain()
  }

  override _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
    this.chunks.clear()
    this.closeHandleInBackground()
    callback(error)
  }

  private pump(): void {
    while (!this.eof && this.inflight < CONCURRENCY && this.chunks.size < CONCURRENCY) {
      const offset = this.nextOffset
      this.nextOffset += CHUNK_SIZE
      this.inflight += 1
      this.readSlot(offset, (error, data) => {
        this.inflight -= 1
        if (this.destroyed) return
        if (error !== null && error !== undefined) {
          this.destroy(error)
          return
        }
        if (data.length === 0) this.eof = true
        else this.chunks.set(offset, data)
        this.drain()
        this.pump()
      })
    }
  }

  /** 短读要接着读完这一槽，否则后续槽的偏移会对不上。 */
  private readSlot(
    offset: number,
    done: (error: Error | null | undefined, data: Buffer) => void,
  ): void {
    const buffer = Buffer.allocUnsafe(CHUNK_SIZE)
    const step = (filled: number): void => {
      this.sftp.read(
        this.handle,
        buffer,
        filled,
        CHUNK_SIZE - filled,
        offset + filled,
        (error, bytesRead) => {
          if (error !== null && error !== undefined) {
            done(error, buffer.subarray(0, filled))
            return
          }
          if (bytesRead <= 0) {
            done(undefined, buffer.subarray(0, filled))
            return
          }
          const next = filled + bytesRead
          if (next >= CHUNK_SIZE) {
            done(undefined, buffer)
            return
          }
          step(next)
        },
      )
    }
    step(0)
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

  /** 取消/销毁时不等 SFTP CLOSE 响应：它排在所有在途 read 后面。 */
  private closeHandleInBackground(): void {
    if (this.handleClosed) return
    this.handleClosed = true
    this.sftp.close(this.handle, () => {})
  }
}

interface DeferredWrite {
  callback: (error?: Error | null) => void
}

/** 写入按显式偏移提交，允许乱序完成；在途数到上限后才让 Node 继续喂数据。 */
class PipelinedWriteStream extends Writable {
  private readonly sftp: SftpWritePort
  private readonly handle: Buffer
  private position = 0
  private inflight = 0
  private deferred: DeferredWrite | undefined
  private finalCallback: ((error?: Error | null) => void) | undefined
  private failure: Error | undefined
  private handleClosed = false

  constructor(sftp: SftpWritePort, handle: Buffer) {
    super({ highWaterMark: CHUNK_SIZE * 2 })
    this.sftp = sftp
    this.handle = handle
  }

  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    const position = this.position
    this.position += chunk.length
    this.inflight += 1
    this.sftp.write(this.handle, chunk, 0, chunk.length, position, (error) => {
      this.inflight -= 1
      if (this.destroyed) return
      if (error !== null && error !== undefined) {
        if (this.failure === undefined) {
          this.failure = error
          this.destroy(error)
        }
        return
      }
      this.resumeWriter()
      this.finishIfDrained()
    })

    if (this.inflight < CONCURRENCY) {
      callback()
      return
    }
    this.deferred = { callback }
  }

  override _final(callback: (error?: Error | null) => void): void {
    if (this.failure !== undefined) {
      callback(this.failure)
      return
    }
    if (this.inflight === 0) {
      this.closeHandle(callback)
      return
    }
    this.finalCallback = callback
  }

  override _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
    this.deferred = undefined
    this.finalCallback = undefined
    this.closeHandleInBackground()
    callback(error)
  }

  private resumeWriter(): void {
    const deferred = this.deferred
    if (deferred !== undefined && this.inflight < CONCURRENCY) {
      this.deferred = undefined
      deferred.callback()
    }
  }

  private finishIfDrained(): void {
    const finalCallback = this.finalCallback
    if (this.destroyed || this.inflight > 0 || finalCallback === undefined) return
    this.finalCallback = undefined
    this.closeHandle(finalCallback)
  }

  private closeHandle(callback: (error?: Error | null) => void): void {
    if (this.handleClosed) {
      callback()
      return
    }
    this.handleClosed = true
    this.sftp.close(this.handle, (error) => callback(error ?? undefined))
  }

  /** 取消/销毁时不等 SFTP CLOSE 响应：它排在所有在途 write 后面。 */
  private closeHandleInBackground(): void {
    if (this.handleClosed) return
    this.handleClosed = true
    this.sftp.close(this.handle, () => {})
  }
}

export function createPipelinedReadStream(
  sftp: SftpReadPort,
  handle: Buffer,
  start: number,
): Readable {
  return new PipelinedReadStream(sftp, handle, start)
}

export function createPipelinedWriteStream(sftp: SftpWritePort, handle: Buffer): Writable {
  return new PipelinedWriteStream(sftp, handle)
}
