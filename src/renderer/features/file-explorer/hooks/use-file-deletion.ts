import { useTranslation } from 'react-i18next'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { type FileInfo } from '@shared/types/index.js'
import { protocolApi } from '../../../api/protocol.js'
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

  const runDelete = async (
    files: FileInfo[],
    remove: (file: FileInfo) => Promise<void>,
    messages: DeleteMessages,
  ): Promise<boolean> => {
    let succeeded = 0

    await execute(async () => {
      const failures: Array<{ file: FileInfo; error: unknown }> = []
      for (const file of files) {
        try {
          await remove(file)
          succeeded += 1
        } catch (error) {
          failures.push({ file, error })
        }
      }

      const [firstFailure] = failures
      if (firstFailure) {
        const reason = resolveErrorMessage(t, firstFailure.error)
        const message =
          failures.length === 1
            ? t(($) => $.toast.failureWithName, {
                failed: messages.failed,
                name: firstFailure.file.name,
                message: reason,
              })
            : t(($) => $.toast.partialFailure, {
                failed: messages.failed,
                count: failures.length,
                name: firstFailure.file.name,
                message: reason,
              })
        addToast({ type: TOAST_TYPE.ERROR, message })
      } else {
        addToast({ type: TOAST_TYPE.SUCCESS, message: messages.success })
      }

      if (succeeded > 0) {
        await invalidateSession(sessionId)
      }
    })

    return succeeded === files.length
  }

  const handleDelete = (files: FileInfo[]): Promise<boolean> => {
    if (files.length === 0) return Promise.resolve(false)
    return runDelete(files, (file) => protocolApi.delete(sessionId, file), {
      failed: t(($) => $.toast.deleteFailed),
      success: t(($) => $.toast.deleteSuccess),
    })
  }

  const handleFastDelete = (file: FileInfo): Promise<boolean> =>
    runDelete([file], (item) => protocolApi.deleteFast(sessionId, item), {
      failed: t(($) => $.toast.fastDeleteFailed),
      success: t(($) => $.toast.fastDeleteSuccess),
    })

  return { handleDelete, handleFastDelete }
}

export default useFileDeletion
