import type { TFunction } from 'i18next'
import type { BatchOperationFailure, ErrorInfo, FileInfo } from '@shared/types/index.js'
import { toAppError, type ErrorCode } from '@shared/domain/error.js'
import { pathBasename } from '@shared/utils/index.js'
import { isApiError } from '../../../api/result.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'

/** 把任意异常归一化为可按 ErrorCode 翻译的 AppError。 */
export function toErrorInfo(error: unknown, fallbackCode: ErrorCode): ErrorInfo {
  return isApiError(error) ? error.appError : toAppError(error, fallbackCode)
}

/** 批量请求整体失败时，把同一个错误映射到所有条目路径。 */
export function batchFailuresOf(
  files: readonly Pick<FileInfo, 'absolutePath'>[],
  error: unknown,
  fallbackCode: ErrorCode,
): BatchOperationFailure[] {
  const errorInfo = toErrorInfo(error, fallbackCode)
  return files.map((file) => ({ path: file.absolutePath, error: errorInfo }))
}

/** 批量操作失败时的统一提示；全部成功返回 null，由调用方决定成功提示。 */
export function batchFailureMessage(
  files: readonly FileInfo[],
  failures: readonly BatchOperationFailure[],
  failedLabel: string,
  t: TFunction,
): string | null {
  const [firstFailure] = failures
  if (firstFailure === undefined) return null

  const firstFile = files.find((file) => file.absolutePath === firstFailure.path)
  const name = firstFile?.name ?? pathBasename(firstFailure.path)
  const reason = resolveErrorMessage(t, firstFailure.error)

  return failures.length === 1
    ? t(($) => $.toast.failureWithName, { failed: failedLabel, name, message: reason })
    : t(($) => $.toast.partialFailure, {
        failed: failedLabel,
        count: failures.length,
        name,
        message: reason,
      })
}
