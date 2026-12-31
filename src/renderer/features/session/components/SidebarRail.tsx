import { Cloud, Globe, PanelLeftOpen, Plug, Plus, Server, Terminal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ConnectionConfig, Session } from '@shared/types/index.js'
import { PROTOCOL } from '@shared/constants/index.js'
import { formatCommandShortcut } from '../../../commands/shortcuts.js'
import { IconButton, Tooltip } from '../../../components/ui/index.js'
import { cn } from '../../../utils/index.js'
import { useIsConnecting } from '../stores/connect-requests.js'

interface SidebarRailProps {
  connections: readonly ConnectionConfig[]
  activeSessionId: string | undefined
  getSessionByConnectionId: (id: string) => Session | undefined
  onSelectSession: (sessionId: string) => void
  onNewConnection: () => void
  onExpand: () => void
}

function protocolIconOf(protocol: ConnectionConfig['protocol']) {
  if (protocol === PROTOCOL.SFTP) return <Terminal className="size-4 stroke-current stroke-2" />
  if (protocol === PROTOCOL.SMB) return <Server className="size-4 stroke-current stroke-2" />
  if (protocol === PROTOCOL.S3) return <Cloud className="size-4 stroke-current stroke-2" />
  return <Globe className="size-4 stroke-current stroke-2" />
}

interface RailConnectionButtonProps {
  connection: ConnectionConfig
  session: Session | undefined
  isActive: boolean
  onSelectSession: (sessionId: string) => void
  onExpand: () => void
}

const RailConnectionButton = ({
  connection,
  session,
  isActive,
  onSelectSession,
  onExpand,
}: RailConnectionButtonProps) => {
  const isConnecting = useIsConnecting(connection.id)
  const isConnected = session?.isConnected ?? false
  const label = connection.name ?? connection.host
  const protocol = connection.protocol.toUpperCase()
  const account = connection.domain
    ? `${connection.domain}\\${connection.username}`
    : connection.username
  const endpoint =
    account === ''
      ? `${connection.host}:${connection.port}`
      : `${account}@${connection.host}:${connection.port}`
  const detail = `${protocol} · ${endpoint}`

  return (
    <Tooltip
      label={
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{label}</span>
          <span className="text-text-muted">{detail}</span>
        </span>
      }
      side="right"
    >
      <button
        type="button"
        data-testid="connection-rail-item"
        data-connection-id={connection.id}
        aria-label={`${label}, ${detail}`}
        aria-pressed={isActive}
        onClick={() => {
          if (session) onSelectSession(session.sessionId)
          else onExpand()
        }}
        className={cn(
          'relative flex size-9 shrink-0 items-center justify-center rounded-md border bg-transparent transition-colors',
          'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2',
          isActive
            ? 'border-accent bg-selected text-accent'
            : 'border-transparent text-text-muted hover:bg-hover hover:text-text',
        )}
      >
        {protocolIconOf(connection.protocol)}
        <span
          aria-hidden="true"
          className={cn(
            'absolute right-1 bottom-1 size-1.5 rounded-full',
            isConnected
              ? 'bg-status-connected'
              : isConnecting
                ? 'bg-accent'
                : 'bg-status-disconnected',
          )}
        />
      </button>
    </Tooltip>
  )
}

/** 折叠态侧栏：只保留展开/新建与连接图标，用于窄窗口或释放文件区宽度。 */
export const SidebarRail = ({
  connections,
  activeSessionId,
  getSessionByConnectionId,
  onSelectSession,
  onNewConnection,
  onExpand,
}: SidebarRailProps) => {
  const { t } = useTranslation()

  return (
    <div
      className="size-full flex flex-col items-center gap-1.5 py-2 overflow-hidden"
      data-testid="sidebar-rail"
    >
      <Tooltip
        label={t(($) => $.connection.expandSidebar)}
        shortcut={formatCommandShortcut('sidebar.toggle')}
        side="right"
      >
        <IconButton
          onClick={onExpand}
          label={t(($) => $.connection.expandSidebar)}
          nativeTitle={false}
          testId="sidebar-expand"
        >
          <PanelLeftOpen className="size-4 stroke-current stroke-2" />
        </IconButton>
      </Tooltip>
      <Tooltip label={t(($) => $.connection.newConnection)} side="right">
        <IconButton
          onClick={onNewConnection}
          label={t(($) => $.connection.newConnection)}
          nativeTitle={false}
          testId="connection-new"
        >
          <Plus className="size-4 stroke-current stroke-2" />
        </IconButton>
      </Tooltip>

      <div className="my-1 h-px w-6 shrink-0 bg-border" aria-hidden="true" />

      <div className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden flex flex-col items-center gap-1.5 px-1">
        {connections.length === 0 ? (
          <Plug className="mt-2 size-4 stroke-text-muted stroke-[1.5]" aria-hidden="true" />
        ) : (
          connections.map((connection) => {
            const session = getSessionByConnectionId(connection.id)
            return (
              <RailConnectionButton
                key={connection.id}
                connection={connection}
                session={session}
                isActive={session !== undefined && session.sessionId === activeSessionId}
                onSelectSession={onSelectSession}
                onExpand={onExpand}
              />
            )
          })
        )}
      </div>
    </div>
  )
}

export default SidebarRail
