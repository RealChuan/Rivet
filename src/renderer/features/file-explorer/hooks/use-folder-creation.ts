import { useTranslation } from 'react-i18next'
import { joinPaths } from '@shared/utils/index.js'
import { protocolApi } from '../../../api/protocol.js'
import { useFileOperation } from './use-file-operation.js'

interface UseFolderCreationReturn {
  handleCreateFolder: (currentPath: string, folderName: string) => Promise<void>
}

export const useFolderCreation = (sessionId: string): UseFolderCreationReturn => {
  const { t } = useTranslation()
  const { runAction } = useFileOperation(sessionId)

  const handleCreateFolder = async (currentPath: string, folderName: string) => {
    const newFolderPath = joinPaths(currentPath, folderName)

    await runAction(() => protocolApi.mkdir(sessionId, newFolderPath), {
      success: t(($) => $.toast.createFolderSuccess),
      failure: (reason) => `${t(($) => $.toast.createFolderFailed)}: ${reason}`,
    })
  }

  return { handleCreateFolder }
}

export default useFolderCreation
