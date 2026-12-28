import { ERROR_CODE } from '@shared/constants/index.js'
import { RequestError } from '../ipc/request-registry.js'

interface Waiter {
  key: string
  resolve: () => void
  reject: (error: RequestError) => void
  signal: AbortSignal | undefined
  onAbort: (() => void) | undefined
}

/**
 * 按方向共享的并发槽。key 是 taskId 或 folder op id，
 * 取消只影响指定 key，不需要遍历整张任务表。
 */
export class TaskSemaphore {
  private capacity: number
  private readonly active = new Set<string>()
  private readonly waiters = new Set<Waiter>()

  constructor(capacity: number) {
    this.capacity = Math.max(1, capacity)
  }

  get activeCount(): number {
    return this.active.size
  }

  get waitingKeys(): readonly string[] {
    return [...this.waiters].map((waiter) => waiter.key)
  }

  acquire(key: string, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      return Promise.reject(new RequestError(ERROR_CODE.REQUEST_ABORTED))
    }

    if (this.active.size < this.capacity) {
      this.active.add(key)
      return Promise.resolve()
    }

    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        key,
        resolve,
        reject,
        signal,
        onAbort: undefined,
      }

      this.waiters.add(waiter)
      if (signal) {
        waiter.onAbort = (): void => {
          if (!this.removeWaiter(waiter)) return
          reject(new RequestError(ERROR_CODE.REQUEST_ABORTED))
        }
        signal.addEventListener('abort', waiter.onAbort, { once: true })
      }
    })
  }

  release(key: string): void {
    if (this.active.delete(key)) {
      this.drain()
    }
  }

  cancel(key: string): boolean {
    for (const waiter of this.waiters) {
      if (waiter.key !== key) continue
      if (!this.removeWaiter(waiter)) return false
      waiter.reject(new RequestError(ERROR_CODE.REQUEST_ABORTED))
      return true
    }
    return false
  }

  setCapacity(value: number): void {
    this.capacity = Math.max(1, value)
    this.drain()
  }

  private removeWaiter(waiter: Waiter): boolean {
    if (!this.waiters.delete(waiter)) return false
    this.cleanup(waiter)
    return true
  }

  private cleanup(waiter: Waiter): void {
    if (waiter.signal && waiter.onAbort) {
      waiter.signal.removeEventListener('abort', waiter.onAbort)
    }
  }

  private drain(): void {
    while (this.active.size < this.capacity && this.waiters.size > 0) {
      const waiter = this.waiters.values().next().value
      if (waiter === undefined) return
      this.waiters.delete(waiter)
      this.cleanup(waiter)
      this.active.add(waiter.key)
      waiter.resolve()
    }
  }
}
