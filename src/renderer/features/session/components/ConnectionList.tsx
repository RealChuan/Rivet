import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { PanelLeftClose, Plug } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { type SortOrder } from '@shared/constants/index.js'
import { type ConnectionConfig, type Session } from '@shared/types/index.js'
import { formatCommandShortcut } from '../../../commands/shortcuts.js'
import { IconButton, Tooltip } from '../../../components/ui/index.js'
import DragOverlayContent from './DragOverlayContent.js'
import SortableConnectionItem from './SortableConnectionItem.js'
import SortButton from './SortButton.js'

interface ConnectionListProps {
  connections: ConnectionConfig[]
  activeSessionId: string | undefined
  sortOrder: SortOrder
  onSortClick: () => void
  onReorderConnections: (activeId: string, overId: string) => void
  onSelectSession: (sessionId: string) => void
  onDisconnect: (connectionId: string) => void
  onReconnect: (connection: ConnectionConfig) => void
  onCancelConnect: (connectionId: string) => void
  onEdit: (connection: ConnectionConfig) => void
  onDelete: (connectionId: string) => void
  getSessionByConnectionId: (id: string) => Session | undefined
  onCollapseSidebar: () => void
}

export const ConnectionList = ({
  connections,
  activeSessionId,
  sortOrder,
  onSortClick,
  onReorderConnections,
  onSelectSession,
  onDisconnect,
  onReconnect,
  onCancelConnect,
  onEdit,
  onDelete,
  getSessionByConnectionId,
  onCollapseSidebar,
}: ConnectionListProps) => {
  const { t } = useTranslation()

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      onReorderConnections(String(active.id), String(over.id))
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-1">
        <span className="text-sm font-semibold text-text-muted uppercase tracking-[0.5px]">
          {t(($) => $.connection.connections)}
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <SortButton sortOrder={sortOrder} onClick={onSortClick} />
          <Tooltip
            label={t(($) => $.connection.collapseSidebar)}
            shortcut={formatCommandShortcut('sidebar.toggle')}
            side="bottom"
          >
            <IconButton
              onClick={onCollapseSidebar}
              label={t(($) => $.connection.collapseSidebar)}
              nativeTitle={false}
              size="sm"
              testId="sidebar-collapse"
            >
              <PanelLeftClose className="size-4 stroke-current stroke-2" />
            </IconButton>
          </Tooltip>
        </div>
      </div>
      {connections.length === 0 ? (
        <div className="px-4 py-6 text-center flex-1 flex flex-col items-center justify-center gap-2">
          <div className="size-10 rounded-lg bg-hover flex items-center justify-center">
            <Plug className="size-4 stroke-text-muted stroke-[1.5]" />
          </div>
          <div>
            <p className="text-xs text-text-muted">{t(($) => $.connection.noConnections)}</p>
            <p className="text-xs text-text-muted">{t(($) => $.connection.newConnectionHint)}</p>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 space-y-2">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={connections.map((connection) => connection.id)}
              strategy={verticalListSortingStrategy}
            >
              {connections.map((connection) => {
                const session = getSessionByConnectionId(connection.id)
                return (
                  <SortableConnectionItem
                    key={connection.id}
                    connection={connection}
                    session={session}
                    isActive={session !== undefined && session.sessionId === activeSessionId}
                    onSelect={() => session && onSelectSession(session.sessionId)}
                    onDisconnect={() => void onDisconnect(connection.id)}
                    onReconnect={() => void onReconnect(connection)}
                    onCancelConnect={() => onCancelConnect(connection.id)}
                    onEdit={() => void onEdit(connection)}
                    onDelete={() => onDelete(connection.id)}
                  />
                )
              })}
            </SortableContext>

            <DragOverlayContent
              connections={connections}
              getSessionByConnectionId={getSessionByConnectionId}
            />
          </DndContext>
        </div>
      )}
    </div>
  )
}

export default ConnectionList
