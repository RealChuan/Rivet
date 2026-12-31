import { useTranslation } from 'react-i18next'
import { type FileInfo } from '@shared/types/index.js'
import { protocolApi } from '../../../api/protocol.js'
import { useFileOperation } from './use-file-operation.js'

interface UseFilePermissionsReturn {
  handleChangePermissions: (file: FileInfo, mode: number) => Promise<void>
}

export const useFilePermissions = (sessionId: string): UseFilePermissionsReturn => {
  const { t } = useTranslation()
  const { runAction } = useFileOperation(sessionId)

  const handleChangePermissions = async (file: FileInfo, mode: number) => {
    await runAction(() => protocolApi.chmod(sessionId, file, mode), {
      success: t(($) => $.toast.permissionsSuccess),
      failure: (reason) => reason,
    })
  }

  return { handleChangePermissions }
}

export default useFilePermissions
