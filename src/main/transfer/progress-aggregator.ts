import type { TransferProgressData } from '@shared/types/transfer.js'

export interface ProgressAggregatorOptions {
  flushMs: number
  send: (batch: TransferProgressData[]) => void
  /** 可替换时钟：生产用 performance.now() 保证单调，测试用虚拟时钟。 */
  now?: () => number
}

/** 速度窗口：只看最近 3s 的字节增量，约覆盖 15 条 200ms 上报。 */
const SPEED_WINDOW_MS = 3000
const SPEED_STALE_MS = 30_000

interface SpeedSample {
  bytes: number
  at: number
}

interface SpeedWindow {
  samples: SpeedSample[]
  /** 上一次算出的速度；样本不足或时间跨度为 0 时沿用它。 */
  speed: number | undefined
  /** 最后一次真实上报的时刻；停滞时补的合成样本不刷新它。 */
  reportedAt: number
  /** 停滞补发快照时复用最后一份数据。 */
  latest: TransferProgressData
}

/**
 * 主进程唯一的进度聚合器：同一 task 在一个窗口内只保留最后一条快照，
 * 定时器到点后一次性发送数组。速度按最近 3s 的滑动窗口算，
 * 避免 200ms 单点采样在分块抖动时来回跳。
 */
export class ProgressAggregator {
  private readonly flushMs: number
  private readonly send: (batch: TransferProgressData[]) => void
  private readonly now: () => number
  private pending = new Map<string, TransferProgressData>()
  private timer: NodeJS.Timeout | null = null
  private readonly windows = new Map<string, SpeedWindow>()

  constructor(options: ProgressAggregatorOptions) {
    this.flushMs = options.flushMs
    this.send = options.send
    this.now = options.now ?? (() => performance.now())
  }

  get pendingCount(): number {
    return this.pending.size
  }

  update(data: TransferProgressData): void {
    this.pending.set(data.taskId, this.withSpeed(data))
    this.schedule()
  }

  /** 任务终结时清掉采样：它的速度没有归零的必要，也不该再补发快照。 */
  forget(taskId: string): void {
    this.windows.delete(taskId)
    this.pending.delete(taskId)
  }

  flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.pruneWindows()
    this.refreshIdleSpeeds()

    if (this.pending.size > 0) {
      const batch = [...this.pending.values()]
      this.pending.clear()
      this.send(batch)
    }

    this.schedule()
  }

  dispose(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.pending.clear()
    this.windows.clear()
  }

  private withSpeed(data: TransferProgressData): TransferProgressData {
    const now = this.now()
    const meter = this.windows.get(data.taskId) ?? {
      samples: [],
      speed: undefined,
      reportedAt: now,
      latest: data,
    }

    const last = meter.samples.at(-1)
    // 重试会把累计字节打回 0，旧样本留着会让差值变负。
    if (last !== undefined && data.transferredSize < last.bytes) meter.samples.length = 0

    meter.samples.push({ bytes: data.transferredSize, at: now })
    meter.reportedAt = now
    meter.latest = data
    this.windows.set(data.taskId, meter)
    this.trim(meter, now)
    this.refreshSpeed(meter)

    return meter.speed === undefined ? data : { ...data, speed: meter.speed }
  }

  /**
   * 进度停滞时不会再有新的上报，窗口就永远停在最后一个非零速度上。
   * 这里照搬参考实现的 `bps()`：距最后一条样本满一个窗口就补一条同字节样本，
   * 让速度在这时归零；补发只为把这次变化推给渲染层，此后一直为 0 就不再发。
   */
  private refreshIdleSpeeds(): void {
    const now = this.now()
    for (const [taskId, meter] of this.windows) {
      if (this.pending.has(taskId) || meter.speed === undefined) continue
      const newest = meter.samples.at(-1)
      if (newest === undefined || now - newest.at < SPEED_WINDOW_MS) continue

      const previous = meter.speed
      meter.samples.push({ bytes: newest.bytes, at: now })
      this.trim(meter, now)
      this.refreshSpeed(meter)
      if (meter.speed === undefined || meter.speed === previous) continue

      this.pending.set(taskId, { ...meter.latest, speed: meter.speed })
    }
  }

  private trim(meter: SpeedWindow, now: number): void {
    // 至少保留最新一帧；头部最多多留一个样本，窗口跨度不会小于 SPEED_WINDOW_MS。
    while (meter.samples.length >= 2) {
      const second = meter.samples[1]
      if (second === undefined || now - second.at < SPEED_WINDOW_MS) break
      meter.samples.shift()
    }
  }

  private refreshSpeed(meter: SpeedWindow): void {
    const first = meter.samples[0]
    const newest = meter.samples.at(-1)
    if (first === undefined || newest === undefined) return
    const seconds = (newest.at - first.at) / 1000
    // 同一时刻的两条上报、或时钟回退时分母不为正，沿用上一次的速度。
    if (seconds > 0) meter.speed = (newest.bytes - first.bytes) / seconds
  }

  /** 还有非零速度的窗口时才需要继续 tick，归零后定时器自然停下。 */
  private needsTick(): boolean {
    for (const meter of this.windows.values()) {
      if (meter.speed !== undefined && meter.speed !== 0) return true
    }
    return false
  }

  private schedule(): void {
    if (this.timer !== null || (this.pending.size === 0 && !this.needsTick())) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.flush()
    }, this.flushMs)
  }

  private pruneWindows(): void {
    const now = this.now()
    for (const [taskId, meter] of this.windows) {
      if (now - meter.reportedAt > SPEED_STALE_MS) this.windows.delete(taskId)
    }
  }
}
