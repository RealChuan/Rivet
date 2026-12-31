import { useTranslation } from 'react-i18next'
import { type FileInfo } from '@shared/types/index.js'
import { protocolApi } from '../../../api/protocol.js'
import { useFileOperation } from './use-file-operation.js'

interface UseFileRenamingReturn {
  handleRename: (file: FileInfo, newName: string) => Promise<void>
}

export const useFileRenaming = (sessionId: string): UseFileRenamingReturn => {
  const { t } = useTranslation()
  const { runAction } = useFileOperation(sessionId)

  const handleRename = async (file: FileInfo, newName: string) => {
    await runAction(() => protocolApi.rename(sessionId, file, newName), {
      success: t(($) => $.toast.renameSuccess),
      failure: (reason) => `${t(($) => $.toast.renameFailed)}: ${reason}`,
    })
  }

  return { handleRename }
}

export default useFileRenaming
