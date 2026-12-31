import { useTranslation } from 'react-i18next'
import { ERROR_CODE, TOAST_TYPE } from '@shared/constants/index.js'
import { type BatchOperationFailure, type FileInfo } from '@shared/types/index.js'
import { protocolApi } from '../../../api/protocol.js'
import { useUiStore } from '../../../stores/index.js'
import { batchFailureMessage, batchFailuresOf } from '../utils/file-operation-outcome.js'
import { useDirectoryInvalidation } from './use-directory-invalidation.js'
import { useFileOperation } from './use-file-operation.js'

interface UseFileDeletionReturn {
  handleDelete: (files: FileInfo[]) => Promise<boolean>
  handleFastDelete: (file: FileInfo) => Promise<boolean>
}

export const useFileDeletion = (sessionId: string): UseFileDeletionReturn => {
  const { t } = useTranslation()
  const { invalidateSession } = useDirectoryInvalidation()
  const addToast = useUiStore((state) => state.addToast)
  const { execute, runAction } = useFileOperation(sessionId)

  const handleDelete = (files: FileInfo[]): Promise<boolean> => {
    if (files.length === 0) return Promise.resolve(false)
    return execute(async () => {
      let failures: BatchOperationFailure[]
      try {
        failures = await protocolApi.delete(sessionId, files)
      } catch (error) {
        failures = batchFailuresOf(files, error, ERROR_CODE.DELETE_ERROR)
      }

      const failureMessage = batchFailureMessage(
        files,
        failures,
        t(($) => $.toast.deleteFailed),
        t,
      )
      if (failureMessage !== null) {
        addToast({ type: TOAST_TYPE.ERROR, message: failureMessage })
      } else {
        addToast({ type: TOAST_TYPE.SUCCESS, message: t(($) => $.toast.deleteSuccess) })
      }

      if (failures.length < files.length) {
        await invalidateSession(sessionId)
      }
      return failures.length === 0
    }).then((result) => result ?? false)
  }

  const handleFastDelete = (file: FileInfo): Promise<boolean> =>
    runAction(() => protocolApi.deleteFast(sessionId, file), {
      success: t(($) => $.toast.fastDeleteSuccess),
      failure: (reason) =>
        t(($) => $.toast.failureWithName, {
          failed: t(($) => $.toast.fastDeleteFailed),
          name: file.name,
          message: reason,
        }),
    })

  return { handleDelete, handleFastDelete }
}

export default useFileDeletion
