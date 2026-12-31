import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { formatCommandShortcut } from '../../../commands/shortcuts.js'
import { IconButton, Tooltip } from '../../../components/ui/index.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import { useDirectoryInvalidation } from '../hooks/index.js'

interface FileExplorerRefreshButtonProps {
  sessionId: string
}

/** 第一行路径栏末尾的刷新入口：与地址栏同一视觉层级，释放第二行给视图/筛选。 */
export const FileExplorerRefreshButton = ({ sessionId }: FileExplorerRefreshButtonProps) => {
  const { t } = useTranslation()
  const { invalidateSession } = useDirectoryInvalidation()
  const addToast = useUiStore((state) => state.addToast)

  const handleRefresh = async () => {
    try {
      await invalidateSession(sessionId)
    } catch (error) {
      addToast({
        type: TOAST_TYPE.ERROR,
        message: `${t(($) => $.toast.refreshFailed)}: ${resolveErrorMessage(t, error)}`,
      })
    }
  }

  return (
    <Tooltip
      label={t(($) => $.common.action.refresh)}
      shortcut={formatCommandShortcut('list.refresh')}
    >
      <IconButton
        onClick={() => void handleRefresh()}
        label={t(($) => $.common.action.refresh)}
        nativeTitle={false}
        ariaLabel={t(($) => $.common.action.refresh)}
        size="lg"
        testId="toolbar-refresh"
      >
        <RefreshCw className="size-4 stroke-current stroke-2" />
      </IconButton>
    </Tooltip>
  )
}

export default FileExplorerRefreshButton
