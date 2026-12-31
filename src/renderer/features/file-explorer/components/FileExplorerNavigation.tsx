import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatCommandShortcut } from '../../../commands/shortcuts.js'
import { IconButton, Tooltip } from '../../../components/ui/index.js'

interface FileExplorerNavigationProps {
  canGoBack: boolean
  canGoForward: boolean
  onBack: () => void
  onForward: () => void
}

export const FileExplorerNavigation = ({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
}: FileExplorerNavigationProps) => {
  const { t } = useTranslation()

  return (
    <div className="flex items-center gap-0.5 shrink-0">
      <Tooltip
        label={t(($) => $.fileExplorerList.back)}
        shortcut={formatCommandShortcut('navigate.back')}
      >
        <IconButton
          onClick={onBack}
          disabled={!canGoBack}
          size="lg"
          label={t(($) => $.fileExplorerList.back)}
          nativeTitle={false}
          ariaLabel={t(($) => $.fileExplorerList.back)}
          testId="navigate-back"
        >
          <ArrowLeft className="size-4 stroke-current stroke-2" />
        </IconButton>
      </Tooltip>
      <Tooltip
        label={t(($) => $.fileExplorerList.forward)}
        shortcut={formatCommandShortcut('navigate.forward')}
      >
        <IconButton
          onClick={onForward}
          disabled={!canGoForward}
          size="lg"
          label={t(($) => $.fileExplorerList.forward)}
          nativeTitle={false}
          ariaLabel={t(($) => $.fileExplorerList.forward)}
          testId="navigate-forward"
        >
          <ArrowRight className="size-4 stroke-current stroke-2" />
        </IconButton>
      </Tooltip>
    </div>
  )
}

export default FileExplorerNavigation
