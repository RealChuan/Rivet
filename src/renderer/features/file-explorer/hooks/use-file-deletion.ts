import { useTranslation } from 'react-i18next'
import { ERROR_CODE, TOAST_TYPE } from '@shared/constants/index.js'
import { toAppError } from '@shared/domain/error.js'
import { type BatchOperationFailure, type FileInfo } from '@shared/types/index.js'
import { pathBasename } from '@shared/utils/index.js'
import { protocolApi } from '../../../api/protocol.js'
import { isApiError } from '../../../api/result.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import { useDirectoryInvalidation } from './use-directory-invalidation.js'
import { useFileOperation } from './use-file-operation.js'

interface UseFileDeletionReturn {
  handleDelete: (files: FileInfo[]) => Promise<boolean>
  handleFastDelete: (file: FileInfo) => Promise<boolean>
}

interface DeleteMessages {
  failed: string
  success: string
}

export const useFileDeletion = (sessionId: string): UseFileDeletionReturn => {
  const { t } = useTranslation()
  const { invalidateSession } = useDirectoryInvalidation()
  const addToast = useUiStore((state) => state.addToast)
  const { execute } = useFileOperation(sessionId)

  const reportDeleteFailures = (
    files: FileInfo[],
    failures: BatchOperationFailure[],
    messages: DeleteMessages,
  ): void => {
    const [firstFailure] = failures
    if (firstFailure) {
      const file = files.find((item) => item.absolutePath === firstFailure.path)
      const name = file?.name ?? pathBasename(firstFailure.path)
      const reason = resolveErrorMessage(t, firstFailure.error)
      const message =
        failures.length === 1
          ? t(($) => $.toast.failureWithName, {
              failed: messages.failed,
              name,
              message: reason,
            })
          : t(($) => $.toast.partialFailure, {
              failed: messages.failed,
              count: failures.length,
              name,
              message: reason,
            })
      addToast({ type: TOAST_TYPE.ERROR, message })
      return
    }
    addToast({ type: TOAST_TYPE.SUCCESS, message: messages.success })
  }

  const handleDelete = (files: FileInfo[]): Promise<boolean> => {
    if (files.length === 0) return Promise.resolve(false)
    return execute(async () => {
      let failures: BatchOperationFailure[]
      try {
        failures = await protocolApi.delete(sessionId, files)
      } catch (error) {
        const errorInfo = isApiError(error)
          ? error.appError
          : toAppError(error, ERROR_CODE.DELETE_ERROR)
        failures = files.map((file) => ({ path: file.absolutePath, error: errorInfo }))
      }
      reportDeleteFailures(files, failures, {
        failed: t(($) => $.toast.deleteFailed),
        success: t(($) => $.toast.deleteSuccess),
      })
      if (failures.length < files.length) {
        await invalidateSession(sessionId)
      }
      return failures.length === 0
    }).then((result) => result ?? false)
  }

  const handleFastDelete = (file: FileInfo): Promise<boolean> =>
    execute(async () => {
      try {
        await protocolApi.deleteFast(sessionId, file)
        addToast({ type: TOAST_TYPE.SUCCESS, message: t(($) => $.toast.fastDeleteSuccess) })
        await invalidateSession(sessionId)
        return true
      } catch (error) {
        const reason = resolveErrorMessage(t, error)
        addToast({
          type: TOAST_TYPE.ERROR,
          message: t(($) => $.toast.failureWithName, {
            failed: t(($) => $.toast.fastDeleteFailed),
            name: file.name,
            message: reason,
          }),
        })
        return false
      }
    }).then((result) => result ?? false)

  return { handleDelete, handleFastDelete }
}

export default useFileDeletion
