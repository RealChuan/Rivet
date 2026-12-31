import { Plug } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import TextInputDialog from '../../../components/common/TextInputDialog.js'
import { useSessionStore } from '../../session/stores/session.js'
import { useTransferActions } from '../../transfer/hooks/use-transfer-actions.js'
import { TransferActionsContext } from '../contexts/transfer-actions.js'
import { useDirectoryFilter, useFolderCreation, useNavigationHistory } from '../hooks/index.js'
import { directoryScopeKey } from '../utils/directory-scope.js'
import FileExplorerAddressBar from './FileExplorerAddressBar.js'
import FileExplorerNavigation from './FileExplorerNavigation.js'
import FileExplorerRefreshButton from './FileExplorerRefreshButton.js'
import FileExplorerToolbar from './FileExplorerToolbar.js'
import FileView from './FileView.js'

interface FileExplorerAreaProps {
  sessionId: string
}

export const FileExplorerArea = ({ sessionId }: FileExplorerAreaProps) => {
  const { t } = useTranslation()
  const sessions = useSessionStore((state) => state.sessions)
  const activeSession = sessions.find((s) => s.sessionId === sessionId)
  const transferActions = useTransferActions()
  const history = useNavigationHistory(
    sessionId,
    activeSession?.connectionId ?? '',
    activeSession?.currentPath ?? '/',
  )
  const currentPath = activeSession?.currentPath ?? ''
  const { filter, setQuery, setKind } = useDirectoryFilter(
    directoryScopeKey(sessionId, currentPath),
  )
  const { handleCreateFolder } = useFolderCreation(sessionId)
  const [newFolderDialogOpen, setNewFolderDialogOpen] = useState(false)
  const openNewFolderDialog = useCallback(() => setNewFolderDialogOpen(true), [])
  const closeNewFolderDialog = useCallback(() => setNewFolderDialogOpen(false), [])
  const focusListRef = useRef<(() => void) | null>(null)
  const registerFocusList = useCallback((focus: (() => void) | null) => {
    focusListRef.current = focus
  }, [])
  const clearFilter = useCallback(() => {
    setQuery('')
    setKind(undefined)
  }, [setQuery, setKind])
  const focusList = useCallback(() => {
    focusListRef.current?.()
  }, [])

  if (!activeSession?.isConnected) {
    return (
      <div className="flex-1 flex items-center justify-center bg-transparent">
        <div className="text-center p-8">
          <div className="size-12 mx-auto mb-3 rounded-xl bg-hover border border-border flex items-center justify-center">
            <Plug className="size-5 stroke-text-muted stroke-[1.5]" />
          </div>
          <p className="text-sm text-text-muted mb-1">
            {activeSession
              ? t(($) => $.fileExplorerList.disconnected)
              : t(($) => $.connection.noConnections)}
          </p>
          <p className="text-xs text-text-muted opacity-70">
            {activeSession
              ? t(($) => $.fileExplorerList.reconnectHint)
              : t(($) => $.connection.newConnectionHint)}
          </p>
        </div>
      </div>
    )
  }

  return (
    <TransferActionsContext value={transferActions}>
      <div className="flex-1 flex flex-col bg-transparent overflow-hidden">
        <div className="border-b border-border bg-transparent shrink-0">
          <div className="flex h-12 items-center gap-2 px-3">
            <FileExplorerNavigation
              canGoBack={history.canGoBack}
              canGoForward={history.canGoForward}
              onBack={history.goBack}
              onForward={history.goForward}
            />
            <FileExplorerAddressBar
              sessionId={activeSession.sessionId}
              connectionId={activeSession.connectionId}
              currentPath={activeSession.currentPath}
            />
            <FileExplorerRefreshButton sessionId={activeSession.sessionId} />
          </div>
          <div className="flex h-10 items-center border-t border-border px-3">
            <FileExplorerToolbar
              sessionId={activeSession.sessionId}
              filter={filter}
              onQueryChange={setQuery}
              onKindChange={setKind}
              onRequestNewFolder={openNewFolderDialog}
              onFocusList={focusList}
            />
          </div>
        </div>
        <div className="flex-1 overflow-hidden bg-transparent">
          <FileView
            sessionId={activeSession.sessionId}
            currentPath={activeSession.currentPath}
            filter={filter}
            onClearFilter={clearFilter}
            onRequestNewFolder={openNewFolderDialog}
            registerFocusList={registerFocusList}
          />
        </div>
        <TextInputDialog
          open={newFolderDialogOpen}
          onClose={closeNewFolderDialog}
          onSubmit={(folderName) => void handleCreateFolder(currentPath, folderName)}
          title={t(($) => $.file.action.newFolder)}
          placeholder={t(($) => $.textInputDialog.newFolderPlaceholder)}
          submitText={t(($) => $.common.action.create)}
        />
      </div>
    </TransferActionsContext>
  )
}

export default FileExplorerArea
