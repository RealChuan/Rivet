/**
 * 取消/失败后的远端清理不阻塞任务收尾：按有界并发在后台执行，
 * 避免一次取消大量任务时同时发一堆清理请求挤占协议通道。
 */
export const BACKGROUND_CLEANUP_CONCURRENCY = 2

export function createBackgroundQueue(
  concurrency = BACKGROUND_CLEANUP_CONCURRENCY,
): (task: () => Promise<void>) => void {
  const queue: Array<() => Promise<void>> = []
  let active = 0

  const drain = (): void => {
    while (active < concurrency && queue.length > 0) {
      const task = queue.shift()
      if (task === undefined) return
      active += 1
      void task()
        .catch(() => {})
        .finally(() => {
          active -= 1
          drain()
        })
    }
  }

  return (task: () => Promise<void>): void => {
    queue.push(task)
    drain()
  }
}
