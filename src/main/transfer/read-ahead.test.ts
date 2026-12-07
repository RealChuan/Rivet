import type { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { createReadAheadSource, type LocalReadHandle } from './read-ahead.js'

interface HandleStats {
  closeCount: number
  maxConcurrent: number
}

function bufferHandle(
  data: Buffer,
  opts: { maxChunk?: number } = {},
): { handle: LocalReadHandle; stats: HandleStats } {
  const stats: HandleStats = { closeCount: 0, maxConcurrent: 0 }
  let reading = 0
  const handle: LocalReadHandle = {
    read: async (buffer, offset, length, position) => {
      reading += 1
      stats.maxConcurrent = Math.max(stats.maxConcurrent, reading)
      await Promise.resolve()
      reading -= 1
      if (position >= data.length) return 0
      const size = Math.min(length, opts.maxChunk ?? length, data.length - position)
      data.copy(buffer, offset, position, position + size)
      return size
    },
    close: () => {
      stats.closeCount += 1
      return Promise.resolve()
    },
  }
  return { handle, stats }
}

async function collect(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of stream as AsyncIterable<Buffer>) chunks.push(chunk)
  return Buffer.concat(chunks)
}

describe('createReadAheadSource', () => {
  it('按偏移顺序输出全部字节，即使完成顺序是乱的', async () => {
    const data = Buffer.alloc(100 * 1024)
    for (let i = 0; i < data.length; i += 1) data[i] = i % 251
    const { handle } = bufferHandle(data)

    const source = createReadAheadSource(() => Promise.resolve(handle), {
      chunkSize: 4 * 1024,
      concurrency: 4,
    })

    await expect(collect(source)).resolves.toEqual(data)
  })

  it('短读会补齐同一槽，块偏移不会错位', async () => {
    const data = Buffer.alloc(10 * 1024, 0x3c)
    const { handle } = bufferHandle(data, { maxChunk: 1024 })

    const source = createReadAheadSource(() => Promise.resolve(handle), {
      chunkSize: 4 * 1024,
      concurrency: 2,
    })

    await expect(collect(source)).resolves.toEqual(data)
  })

  it('从 start 偏移开始读', async () => {
    const data = Buffer.from('0123456789')
    const { handle } = bufferHandle(data)

    const source = createReadAheadSource(() => Promise.resolve(handle), {
      start: 4,
      chunkSize: 3,
      concurrency: 2,
    })

    await expect(collect(source)).resolves.toEqual(Buffer.from('456789'))
  })

  it('空文件直接结束', async () => {
    const { handle } = bufferHandle(Buffer.alloc(0))

    const source = createReadAheadSource(() => Promise.resolve(handle), {})

    await expect(collect(source)).resolves.toHaveLength(0)
  })

  it('并发预读，但在途数不超过窗口', async () => {
    const data = Buffer.alloc(64 * 1024 * 8, 1)
    const { handle, stats } = bufferHandle(data)

    const source = createReadAheadSource(() => Promise.resolve(handle), {
      chunkSize: 64 * 1024,
      concurrency: 4,
    })

    const output = await collect(source)

    expect(output).toHaveLength(data.length)
    expect(stats.maxConcurrent).toBeGreaterThan(1)
    expect(stats.maxConcurrent).toBeLessThanOrEqual(4)
  })

  it('destroy 时关闭本地句柄，且只关一次', async () => {
    const data = Buffer.alloc(1024 * 1024, 2)
    const { handle, stats } = bufferHandle(data)

    const source = createReadAheadSource(() => Promise.resolve(handle), {
      chunkSize: 64 * 1024,
      concurrency: 4,
    })

    await new Promise<void>((resolve) => {
      source.once('data', () => {
        source.destroy()
      })
      source.once('close', resolve)
    })

    expect(stats.closeCount).toBe(1)
  })

  it('打开失败时以流错误上报', async () => {
    const source = createReadAheadSource(() => Promise.reject(new Error('open failed')), {})

    await expect(collect(source)).rejects.toThrow('open failed')
  })
})
