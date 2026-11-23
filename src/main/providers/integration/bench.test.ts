import { describe, expect, it } from 'vitest'
import { windowedMbps } from './bench.js'

const MB = 1024 * 1024

describe('windowedMbps', () => {
  it('只统计最近 3s 的增量：停滞后归零', () => {
    // 1s 之后不再推进；窗口头部退到 1s 那帧，增量为 0，整段平均仍是 2.5MB/s。
    const samples = [
      { at: 0, bytes: 0 },
      { at: 1000, bytes: 10 * MB },
      { at: 2000, bytes: 10 * MB },
      { at: 3000, bytes: 10 * MB },
      { at: 4000, bytes: 10 * MB },
    ]

    expect(windowedMbps(samples)).toBe(0)
  })

  it('头部取「再往前一格就短于窗口」的那一帧', () => {
    const samples = [
      { at: 0, bytes: 0 },
      { at: 500, bytes: 5 * MB },
      { at: 1000, bytes: 10 * MB },
      { at: 4000, bytes: 10 * MB },
    ]

    // 4s - 1s 正好 3s：头部是 1s 那帧（增量为 0），不是 0.5s 那帧。
    expect(windowedMbps(samples)).toBe(0)
  })

  it('不足一个窗口时退化为整段', () => {
    const samples = [
      { at: 0, bytes: 0 },
      { at: 1000, bytes: 5 * MB },
    ]

    expect(windowedMbps(samples)).toBe(5)
  })

  it('跨度为 0 时返回 0', () => {
    expect(windowedMbps([{ at: 100, bytes: 10 * MB }])).toBe(0)
  })
})
