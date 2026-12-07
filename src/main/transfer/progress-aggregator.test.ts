import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TransferProgressData } from '@shared/types/transfer.js'
import { ProgressAggregator } from './progress-aggregator.js'

function data(taskId: string, transferredSize: number): TransferProgressData {
  return { taskId, transferredSize }
}

/** 虚拟时钟：速度窗口靠注入的时间推进，不依赖 fake timers。 */
function createClock(): { now: () => number; advance: (ms: number) => void } {
  let current = 0
  return {
    now: () => current,
    advance: (ms) => {
      current += ms
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('ProgressAggregator', () => {
  it('同一 task 在窗口内只保留最后一条快照', async () => {
    vi.useFakeTimers()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
    })

    aggregator.update(data('t1', 100))
    aggregator.update(data('t2', 50))
    aggregator.update(data('t1', 500))

    expect(aggregator.pendingCount).toBe(2)
    await vi.advanceTimersByTimeAsync(199)
    expect(batches).toEqual([])

    await vi.advanceTimersByTimeAsync(1)
    expect(batches).toHaveLength(1)
    expect(batches[0]).toEqual([data('t1', 500), data('t2', 50)])
    expect(aggregator.pendingCount).toBe(0)
  })

  it('flush 立即发送并清空 pending', () => {
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
    })

    aggregator.update(data('t1', 100))
    aggregator.flush()

    expect(batches).toEqual([[data('t1', 100)]])
    expect(aggregator.pendingCount).toBe(0)

    aggregator.flush()
    expect(batches).toHaveLength(1)
  })

  it('按窗口内的字节增量算出速度，附在快照上', () => {
    const clock = createClock()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
      now: clock.now,
    })

    aggregator.update(data('t1', 0))
    clock.advance(1000)
    aggregator.update(data('t1', 2_000_000))
    aggregator.flush()

    expect(batches.at(-1)?.[0]).toMatchObject({ transferredSize: 2_000_000, speed: 2_000_000 })

    aggregator.dispose()
  })

  it('窗口只保留最近 3s 的样本', () => {
    const clock = createClock()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
      now: clock.now,
    })

    aggregator.update(data('t1', 10_000_000))
    clock.advance(1000)
    aggregator.update(data('t1', 10_000_000))
    clock.advance(1000)
    aggregator.update(data('t1', 10_000_000))
    clock.advance(2500)
    aggregator.update(data('t1', 13_000_000))
    aggregator.flush()

    // 0s 那帧被清掉；头部退到 1s，窗口跨度 3.5s 而不是从 0s 起的 4.5s。
    expect(batches.at(-1)?.[0]).toMatchObject({ speed: 3_000_000 / 3.5 })

    aggregator.dispose()
  })

  it('同一时刻的两次上报不产生速度', () => {
    const clock = createClock()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
      now: clock.now,
    })

    aggregator.update(data('t1', 0))
    aggregator.update(data('t1', 1000))
    aggregator.flush()

    expect(batches.at(-1)?.[0]?.speed).toBeUndefined()
  })

  it('重试把字节打回 0 时重置窗口，不产生负速度', () => {
    const clock = createClock()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
      now: clock.now,
    })

    aggregator.update(data('t1', 0))
    clock.advance(1000)
    aggregator.update(data('t1', 50_000_000))
    clock.advance(200)
    aggregator.update(data('t1', 0))
    aggregator.flush()

    // 窗口已清空，样本不够时沿用上一次的速度。
    expect(batches.at(-1)?.[0]?.speed).toBe(50_000_000)

    clock.advance(1000)
    aggregator.update(data('t1', 10_000_000))
    aggregator.flush()

    expect(batches.at(-1)?.[0]).toMatchObject({ transferredSize: 10_000_000, speed: 10_000_000 })

    aggregator.dispose()
  })

  it('进度停滞满 3s 后把速度补成 0', async () => {
    vi.useFakeTimers()
    const clock = createClock()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
      now: clock.now,
    })

    aggregator.update(data('t1', 0))
    clock.advance(1000)
    aggregator.update(data('t1', 2_000_000))
    await vi.advanceTimersByTimeAsync(200)
    expect(batches.at(-1)?.[0]).toMatchObject({ speed: 2_000_000 })

    clock.advance(3000)
    await vi.advanceTimersByTimeAsync(200)

    expect(batches.at(-1)?.[0]).toMatchObject({ transferredSize: 2_000_000, speed: 0 })
    aggregator.dispose()
  })

  it('forget 之后不再补发停滞快照', async () => {
    vi.useFakeTimers()
    const clock = createClock()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
      now: clock.now,
    })

    aggregator.update(data('t1', 0))
    clock.advance(1000)
    aggregator.update(data('t1', 2_000_000))
    await vi.advanceTimersByTimeAsync(200)

    const sent = batches.length
    aggregator.forget('t1')
    clock.advance(3000)
    await vi.advanceTimersByTimeAsync(400)

    expect(batches).toHaveLength(sent)
    aggregator.dispose()
  })

  it('dispose 清定时器，之后不再发送', async () => {
    vi.useFakeTimers()
    const batches: TransferProgressData[][] = []
    const aggregator = new ProgressAggregator({
      flushMs: 200,
      send: (batch) => batches.push(batch),
    })

    aggregator.update(data('t1', 100))
    aggregator.dispose()

    await vi.advanceTimersByTimeAsync(1000)
    expect(batches).toEqual([])
    expect(aggregator.pendingCount).toBe(0)
  })
})
