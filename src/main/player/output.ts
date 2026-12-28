import crypto from 'node:crypto'
import { open, readdir, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import type { PlayerId } from '@shared/constants/index.js'
import type { PlayerOutputInfo } from '@shared/types/index.js'

export const PLAYER_LOG_PREFIX = 'rivet-player-'
export const PLAYER_LOG_SUFFIX = '.log'
export const MAX_PLAYER_OUTPUT_LENGTH = 1_000_000

const OUTPUT_POLL_INTERVAL_MS = 200
/** 只关心播放器刚启动就退出/闪退的错误；长时间运行后关闭不再弹窗。 */
export const PLAYER_QUICK_EXIT_WINDOW_MS = 10_000
const ERROR_OUTPUT_PATTERN =
  /\b(error|errors|failed|failure|fatal|unable|cannot|invalid|unsupported|not supported)\b|no protocol handler|could not|not found|无法|错误|失败|不支持|打不开/i

export function createPlayerLogPath(tempDir: string): string {
  return path.join(tempDir, `${PLAYER_LOG_PREFIX}${crypto.randomUUID()}${PLAYER_LOG_SUFFIX}`)
}

export async function removePlayerLog(filePath: string): Promise<void> {
  await unlink(filePath).catch(() => undefined)
}

export async function cleanupPlayerLogs(tempDir: string): Promise<void> {
  let names: string[]
  try {
    names = await readdir(tempDir)
  } catch {
    return
  }
  const targets = names.filter(
    (name) => name.startsWith(PLAYER_LOG_PREFIX) && name.endsWith(PLAYER_LOG_SUFFIX),
  )
  await Promise.all(targets.map((name) => removePlayerLog(path.join(tempDir, name))))
}

export function isPlayerErrorOutput(output: string): boolean {
  return ERROR_OUTPUT_PATTERN.test(output)
}

export function appendPlayerOutput(current: string, chunk: string): string {
  if (current.length >= MAX_PLAYER_OUTPUT_LENGTH) return current
  const remaining = MAX_PLAYER_OUTPUT_LENGTH - current.length
  if (chunk.length <= remaining) return current + chunk
  return `${current}${chunk.slice(0, remaining)}\n[output truncated]`
}

export interface PlayerLogWatcher {
  stop(): Promise<void>
}

/** 轮询 vlc 日志文件的新增内容；vlc 使用行缓冲写入，错误行可及时捕获。 */
export function watchPlayerLog(
  logPath: string,
  onChunk: (chunk: string) => void,
): PlayerLogWatcher {
  let offset = 0
  let stopped = false
  let polling: Promise<void> | null = null
  const decoder = new StringDecoder('utf8')

  const poll = async (): Promise<void> => {
    let size: number
    try {
      size = (await stat(logPath)).size
    } catch {
      return
    }
    if (size <= offset) return

    let handle
    try {
      handle = await open(logPath, 'r')
    } catch {
      return
    }
    try {
      const length = size - offset
      const buffer = Buffer.alloc(length)
      const { bytesRead } = await handle.read(buffer, 0, length, offset)
      if (bytesRead <= 0) return
      offset += bytesRead
      const chunk = decoder.write(buffer.subarray(0, bytesRead))
      if (chunk.length > 0) onChunk(chunk)
    } finally {
      await handle.close().catch(() => undefined)
    }
  }

  const timer = setInterval(() => {
    if (stopped || polling !== null) return
    polling = poll()
      .catch(() => undefined)
      .finally(() => {
        polling = null
      })
  }, OUTPUT_POLL_INTERVAL_MS)
  timer.unref()

  return {
    stop: async () => {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      if (polling !== null) await polling
      await poll().catch(() => undefined)
      const tail = decoder.end()
      if (tail.length > 0) onChunk(tail)
    },
  }
}

export interface PlayerOutputReporter {
  append(chunk: string): void
  finish(exitCode: number | null): void
}

/**
 * 汇总播放器启动初期的输出：
 * - 播放器正常运行期间不上报（错误日志可能只是容错回退，播放器自身也会提示）；
 * - 仅在启动后短时间内退出且输出含错误关键字或退出码异常时，上报完整输出。
 */
export function createPlayerOutputReporter(
  playerId: PlayerId,
  notify: (info: PlayerOutputInfo) => void,
): PlayerOutputReporter {
  const startedAt = Date.now()
  let output = ''
  let reported = false

  return {
    append(chunk) {
      if (chunk.length === 0 || reported) return
      if (Date.now() - startedAt > PLAYER_QUICK_EXIT_WINDOW_MS) {
        output = ''
        return
      }
      output = appendPlayerOutput(output, chunk)
    },

    finish(exitCode) {
      if (reported) return
      if (Date.now() - startedAt > PLAYER_QUICK_EXIT_WINDOW_MS) return
      if (!isPlayerErrorOutput(output) && (exitCode === null || exitCode === 0)) return
      reported = true
      notify({ playerId, output, exitCode })
    },
  }
}
