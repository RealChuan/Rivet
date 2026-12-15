import type { ErrorCode } from '@shared/domain/error.js'
import type { SftpConnection } from './connection-types.js'
import { ProviderError } from '../errors.js'

/** 探测命令成功后的回显；空输出不算「可用」，避免把被拒绝的通道当成支持。 */
const PROBE_MARKER = 'rivet-exec-ok'

/** 失败回传的 stderr 上限，避免把整段输出塞进错误详情。 */
const MAX_SERVER_MESSAGE_CHARS = 4096

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

/** 可用性探测命令；`binary` 只接调用方写死的常量，不接受用户输入。 */
export function execProbeCommand(binary: string): string {
  return `command -v ${binary} >/dev/null 2>&1 && printf ${PROBE_MARKER}`
}

export interface ExecFailure {
  /** 命令失败（含探测的传输层失败）时抛出的错误码。 */
  readonly errorCode: ErrorCode
  readonly message: string
}

export interface ExecOps {
  /** 连接重建后清空探测结果。 */
  reset(): void
  /**
   * 命令族是否可用。结果按 `binary` 缓存；探测本身失败（连接中断、通道被拒）
   * 不缓存，按 `failure` 包装抛出，否则一次瞬断会让本会话后续快操作全部误报。
   */
  probe(binary: string, failure: ExecFailure, signal?: AbortSignal): Promise<boolean>
  /**
   * 执行调用方构造好的受控命令。输出缺少 `marker` 视为失败并附上截断的
   * serverMessage；取消错误原样抛出。
   */
  run(command: string, marker: string, failure: ExecFailure, signal?: AbortSignal): Promise<string>
}

function serverMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createExecOps(connection: SftpConnection): ExecOps {
  const availability = new Map<string, boolean>()

  const fail = (failure: ExecFailure, serverMessage: string | undefined): ProviderError =>
    new ProviderError(failure.errorCode, failure.message, {
      ...(serverMessage !== undefined ? { serverMessage } : {}),
    })

  const probe = async (
    binary: string,
    failure: ExecFailure,
    signal?: AbortSignal,
  ): Promise<boolean> => {
    const cached = availability.get(binary)
    if (cached !== undefined) return cached

    let output: string
    try {
      output = await connection.exec(execProbeCommand(binary), signal)
    } catch (error) {
      if (signal?.aborted) throw error
      throw fail(failure, serverMessageOf(error))
    }

    const available = output.includes(PROBE_MARKER)
    availability.set(binary, available)
    return available
  }

  return {
    reset: () => {
      availability.clear()
    },

    probe,

    run: async (command, marker, failure, signal) => {
      let output: string
      try {
        output = await connection.exec(command, signal)
      } catch (error) {
        if (signal?.aborted) throw error
        throw fail(failure, serverMessageOf(error))
      }

      if (!output.includes(marker)) {
        const serverMessage = output.trim().slice(0, MAX_SERVER_MESSAGE_CHARS)
        throw fail(failure, serverMessage === '' ? undefined : serverMessage)
      }

      return output
    },
  }
}
