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
    let deleted = false

    await execute(async () => {
      for (const file of files) {
        try {
          await remove(file)
        } catch (error) {
          addToast({
            type: TOAST_TYPE.ERROR,
            message: `${messages.failed}: ${resolveErrorMessage(t, error)}`,
          })
          return
        }
      }

      addToast({ type: TOAST_TYPE.SUCCESS, message: messages.success })
      deleted = true
      await invalidateSession(sessionId)
    })

    return deleted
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
