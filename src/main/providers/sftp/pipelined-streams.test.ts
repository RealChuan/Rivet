import { finished } from 'node:stream/promises'
import { describe, expect, it, vi } from 'vitest'
import type { SftpReadPort, SftpWritePort } from './pipelined-streams.js'
import { createPipelinedReadStream, createPipelinedWriteStream } from './pipelined-streams.js'

const CHUNK = 64 * 1024
const CONCURRENCY = 32
const HANDLE = Buffer.from('handle')

type ReadCallback = (error: Error | null | undefined, bytesRead: number) => void

function makeReadPort(size: number, maxBytesPerRead = CHUNK) {
  let inflight = 0
  let maxInflight = 0
  const close = vi.fn((_handle: Buffer, callback: (error?: Error | null) => void) => callback(null))
  const port: SftpReadPort = {
    close,
    read: (
      _handle: Buffer,
      buffer: Buffer,
      offset: number,
      length: number,
      position: number,
      callback: ReadCallback,
    ) => {
      inflight += 1
      maxInflight = Math.max(maxInflight, inflight)
      // 靠后的槽先完成，验证乱序返回时的顺序输出。
      const delay = 1 + ((position / CHUNK) % 8)
      setTimeout(() => {
        inflight -= 1
        if (position >= size) {
          callback(null, 0)
          return
        }
        const count = Math.min(length, size - position, maxBytesPerRead)
        buffer.fill(Math.floor(position / CHUNK) % 256, offset, offset + count)
        callback(null, count)
      }, delay)
    },
  }
  return { port, close, maxInflight: () => maxInflight }
}

function collect(stream: NodeJS.ReadableStream): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    stream.on('data', (chunk: Buffer) => chunks.push(chunk))
    stream.on('end', () => resolve(Buffer.concat(chunks)))
    stream.on('error', reject)
  })
}

describe('createPipelinedReadStream', () => {
  it('乱序完成时仍按偏移顺序输出，且在途数不超过上限', async () => {
    const size = CHUNK * 40
    const { port, close, maxInflight } = makeReadPort(size)

    const stream = createPipelinedReadStream(port, HANDLE, 0)
    const data = await collect(stream)

    expect(data.length).toBe(size)
    for (const index of [0, 1, 7, 31, 39]) {
      expect(data[index * CHUNK]).toBe(index % 256)
    }
    expect(maxInflight()).toBeLessThanOrEqual(CONCURRENCY)
    expect(close).toHaveBeenCalledOnce()
  })

  it('从 start 偏移开始读', async () => {
    const size = CHUNK * 10
    const start = CHUNK * 4
    const { port } = makeReadPort(size)

    const data = await collect(createPipelinedReadStream(port, HANDLE, start))

    expect(data.length).toBe(size - start)
    expect(data[0]).toBe(4 % 256)
  })

  it('短读会接着读满同一槽，不丢数据', async () => {
    const size = 300
    const { port } = makeReadPort(size, 100)

    const data = await collect(createPipelinedReadStream(port, HANDLE, 0))

    expect(data.length).toBe(size)
    expect(data[299]).toBe(0)
  })

  it('destroy 会关闭 handle', async () => {
    const { port, close } = makeReadPort(CHUNK * 8)
    const stream = createPipelinedReadStream(port, HANDLE, 0)
    stream.on('data', () => {})

    await new Promise<void>((resolve) => {
      stream.on('close', resolve)
      stream.destroy()
    })

    expect(close).toHaveBeenCalledOnce()
  })
})

function makeWritePort() {
  const writes = new Map<number, Buffer>()
  let inflight = 0
  let maxInflight = 0
  const close = vi.fn((_handle: Buffer, callback: (error?: Error | null) => void) => callback(null))
  const port: SftpWritePort = {
    close,
    write: (
      _handle: Buffer,
      buffer: Buffer,
      offset: number,
      length: number,
      position: number,
      callback: (error?: Error | null) => void,
    ) => {
      inflight += 1
      maxInflight = Math.max(maxInflight, inflight)
      writes.set(position, Buffer.from(buffer.subarray(offset, offset + length)))
      setTimeout(
        () => {
          inflight -= 1
          callback(null)
        },
        1 + ((position / CHUNK) % 5),
      )
    },
  }
  return { port, writes, close, maxInflight: () => maxInflight }
}

describe('createPipelinedWriteStream', () => {
  it('按显式偏移写入，finish 前关闭 handle', async () => {
    const { port, writes, close, maxInflight } = makeWritePort()
    const stream = createPipelinedWriteStream(port, HANDLE)

    for (let index = 0; index < 40; index += 1) {
      stream.write(Buffer.alloc(CHUNK, index))
    }
    stream.end()
    await finished(stream)

    expect(writes.size).toBe(40)
    expect(writes.get(0)?.[0]).toBe(0)
    expect(writes.get(CHUNK * 39)?.[0]).toBe(39)
    expect(maxInflight()).toBeLessThanOrEqual(CONCURRENCY)
    expect(close).toHaveBeenCalledOnce()
  })

  it('写入失败时销毁流并关闭 handle', async () => {
    const close = vi.fn((_handle: Buffer, callback: (error?: Error | null) => void) =>
      callback(null),
    )
    const port: SftpWritePort = {
      close,
      write: (
        _handle: Buffer,
        _buffer: Buffer,
        _offset: number,
        _length: number,
        _position: number,
        callback: (error?: Error | null) => void,
      ) => {
        setTimeout(() => callback(new Error('boom')), 1)
      },
    }
    const stream = createPipelinedWriteStream(port, HANDLE)
    stream.on('error', () => {})

    stream.write(Buffer.alloc(16))

    await expect(finished(stream)).rejects.toThrow('boom')
    expect(close).toHaveBeenCalled()
  })

  it('销毁时不等待 SFTP CLOSE 响应', async () => {
    const close = vi.fn((_handle: Buffer, _callback: (error?: Error | null) => void) => {})
    const port: SftpWritePort = {
      close,
      write: (
        _handle: Buffer,
        _buffer: Buffer,
        _offset: number,
        _length: number,
        _position: number,
        _callback: (error?: Error | null) => void,
      ) => {},
    }
    const stream = createPipelinedWriteStream(port, HANDLE)
    stream.on('error', () => {})
    stream.write(Buffer.alloc(16))

    stream.destroy(new Error('cancelled'))

    await expect(finished(stream)).rejects.toThrow('cancelled')
    expect(close).toHaveBeenCalled()
  })

  it('end 后销毁时不等待在途写入与 CLOSE 响应', async () => {
    const close = vi.fn((_handle: Buffer, _callback: (error?: Error | null) => void) => {})
    const port: SftpWritePort = {
      close,
      write: (
        _handle: Buffer,
        _buffer: Buffer,
        _offset: number,
        _length: number,
        _position: number,
        _callback: (error?: Error | null) => void,
      ) => {},
    }
    const stream = createPipelinedWriteStream(port, HANDLE)
    stream.on('error', () => {})
    stream.write(Buffer.alloc(16))
    stream.end()
    const done = finished(stream)

    stream.destroy(new Error('cancelled'))

    await expect(done).rejects.toThrow('cancelled')
    expect(close).toHaveBeenCalled()
  })
})
