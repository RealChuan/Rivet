import { TRANSFER_CONFIG } from '@shared/constants/index.js'

/** 可替换时钟：生产用真实时间，测试用虚拟时钟。 */
export interface RateLimiterClock {
  now(): number
  sleep(ms: number, signal: AbortSignal): Promise<void>
}

/** 取消原因可能是任意值，统一收敛成 Error。 */
function abortError(signal: AbortSignal): Error {
  const reason: unknown = signal.reason
  return reason instanceof Error
    ? reason
    : new Error('transfer aborted while waiting for bandwidth')
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(abortError(signal))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    if (signal.aborted) {
      clearTimeout(timer)
      reject(abortError(signal))
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

const DEFAULT_CLOCK: RateLimiterClock = {
  now: () => performance.now(),
  sleep: defaultSleep,
}

/**
 * 一个方向的共享配额：按「块大小 ÷ 速率」预约放行时刻，所有并发任务排在同一条时间线上，
 * 因此拿到的是总带宽而不是各任务一份。空闲时不累积突发额度。
 */
export class TransferRateLimiter {
  private readonly clock: RateLimiterClock
  /** 每毫秒可用字节数；`0` 表示不限速。 */
  private bytesPerMs = 0
  /** 下一次可以把数据交给下游的时刻（与 `clock.now()` 同一时基）。 */
  private nextAvailableAt = 0
  /** 改速时唤醒当前正在等待配额的块，让它们按新速率重新排队。 */
  private readonly waiters = new Set<() => void>()

  constructor(clock: RateLimiterClock = DEFAULT_CLOCK) {
    this.clock = clock
  }

  get bytesPerSecond(): number {
    return this.bytesPerMs * 1000
  }

  setBytesPerSecond(value: number): void {
    const clamped = Math.min(
      TRANSFER_CONFIG.MAX_SPEED_LIMIT,
      Math.max(TRANSFER_CONFIG.MIN_SPEED_LIMIT, value),
    )
    this.bytesPerMs = clamped / 1000
    // 清空旧预约，否则上一档速率排下的等待会压住新速率；同时唤醒已睡下的等待者重排。
    this.nextAvailableAt = 0
    for (const wake of [...this.waiters]) wake()
  }

  /** 预约 `bytes` 字节的配额；等待时长含这块数据自身的传输时间，短传输也不会抢跑。 */
  async consume(bytes: number, signal: AbortSignal): Promise<void> {
    if (bytes <= 0) return
    signal.throwIfAborted()

    for (;;) {
      if (this.bytesPerMs <= 0) return
      signal.throwIfAborted()

      const now = this.clock.now()
      const startAt = Math.max(now, this.nextAvailableAt)
      const finishAt = startAt + bytes / this.bytesPerMs
      this.nextAvailableAt = finishAt
      const waitMs = finishAt - now
      if (waitMs < 1) return

      const changed = await this.waitOrRateChange(waitMs, signal)
      if (!changed) return
    }
  }

  /** 返回 true 表示等待期间速率变化，调用方需要按新速率重新预约；false 表示正常等待完成。 */
  private waitOrRateChange(waitMs: number, signal: AbortSignal): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
      let settled = false
      const wakeController = new AbortController()

      const cleanup = (): void => {
        this.waiters.delete(wake)
        signal.removeEventListener('abort', onAbort)
      }

      const onAbort = (): void => {
        if (settled) return
        settled = true
        cleanup()
        wakeController.abort()
        reject(abortError(signal))
      }

      const wake = (): void => {
        if (settled) return
        settled = true
        cleanup()
        wakeController.abort()
        resolve(true)
      }

      if (signal.aborted) {
        onAbort()
        return
      }

      this.waiters.add(wake)
      signal.addEventListener('abort', onAbort, { once: true })

      const combined = AbortSignal.any([signal, wakeController.signal])
      this.clock.sleep(waitMs, combined).then(
        () => {
          if (settled) return
          settled = true
          cleanup()
          resolve(false)
        },
        (error: unknown) => {
          if (settled) return
          settled = true
          cleanup()
          if (signal.aborted) {
            reject(abortError(signal))
            return
          }
          reject(error instanceof Error ? error : new Error('rate limit wait failed'))
        },
      )
    })
  }
}
