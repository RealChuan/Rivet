import type React from 'react'
import { FolderPlus, Upload, FolderUp, ChevronDown, SquareTerminal } from 'lucide-react'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import { PROTOCOL, type FileKind } from '@shared/constants/index.js'
import type { DirectoryFilter } from '../utils/directory-filter.js'
import { formatCommandShortcut } from '../../../commands/shortcuts.js'
import { IconButton, Tooltip } from '../../../components/ui/index.js'
import { cn } from '../../../utils/index.js'
import { useConnectionStore } from '../../session/stores/connection.js'
import { useSessionStore } from '../../session/stores/session.js'
import { useTerminalStore } from '../../terminal/index.js'
import { useTransferDialog } from '../hooks/index.js'
import FileExplorerFilter from './FileExplorerFilter.js'
import FileKindFilter from './FileKindFilter.js'
import FileSortControls from './FileSortControls.js'
import FileViewControls from './FileViewControls.js'

interface FileExplorerToolbarProps {
  sessionId: string
  filter: DirectoryFilter
  onQueryChange: (query: string) => void
  onKindChange: (kind: FileKind | undefined) => void
  onRequestNewFolder: () => void
  onFocusList?: (() => void) | undefined
}

const ICON_CLASS = 'w-4 h-4 stroke-current stroke-2'
const ICON_CLASS_SM = 'w-3.5 h-3.5 stroke-current stroke-2'

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2'

interface ToolTextButtonProps {
  onClick?: (() => void) | undefined
  label: string
  testId?: string
  isMenu?: boolean
  nativeTitle?: boolean
  ref?: React.Ref<HTMLButtonElement>
  children: React.ReactNode
}

const ToolTextButton = ({
  onClick,
  label,
  testId,
  isMenu = false,
  nativeTitle = true,
  ref,
  children,
}: ToolTextButtonProps) => (
  <button
    ref={ref}
    type="button"
    {...(testId ? { 'data-testid': testId } : {})}
    aria-haspopup={isMenu ? 'menu' : undefined}
    onClick={onClick}
    {...(nativeTitle ? { title: label } : {})}
    aria-label={label}
    className={cn(
      'h-7 px-2 rounded-md flex items-center gap-1.5 border-none text-xs text-text transition-colors',
      focusRing,
      'bg-transparent hover:bg-hover',
    )}
  >
    {children}
  </button>
)

const MENU_ITEM_CLASS = cn(
  'flex w-full items-center gap-2 rounded-md bg-transparent px-2.5 py-2 text-left text-xs text-text',
  'border-none outline-none transition-colors data-highlighted:bg-hover',
  focusRing,
)

/**
 * 第二行工具栏：左侧文件操作、中间过滤/类型筛选、右侧视图与终端工具。
 * 所有控件统一 28px 高，三组之间由细分隔线与间距区分；布局由本组件完整拥有。
 */
export const FileExplorerToolbar = ({
  sessionId,
  filter,
  onQueryChange,
  onKindChange,
  onRequestNewFolder,
  onFocusList,
}: FileExplorerToolbarProps) => {
  const { t } = useTranslation()
  const sessions = useSessionStore((state) => state.sessions)
  const session = sessions.find((s) => s.sessionId === sessionId)
  const connections = useConnectionStore((state) => state.connections)
  const toggleTerminal = useTerminalStore((state) => state.toggle)
  const terminalOpen = useTerminalStore((state) => state.isOpen)
  const isSftp =
    connections.find((item) => item.id === session?.connectionId)?.protocol === PROTOCOL.SFTP

  const { openFilePicker, openFolderPicker } = useTransferDialog({
    sessionId,
    currentPath: session?.currentPath ?? '/',
  })

  return (
    <div className="flex w-full min-w-0 items-center gap-3">
      <div className="flex shrink-0 items-center gap-0.5">
        <Tooltip label={t(($) => $.file.action.newFolder)}>
          <ToolTextButton
            onClick={onRequestNewFolder}
            label={t(($) => $.file.action.newFolder)}
            testId="toolbar-new-folder"
            nativeTitle={false}
          >
            <FolderPlus className={ICON_CLASS_SM} />
            {t(($) => $.file.action.newFolder)}
          </ToolTextButton>
        </Tooltip>

        <DropdownMenuPrimitive.Root>
          <DropdownMenuPrimitive.Trigger asChild>
            <ToolTextButton label={t(($) => $.file.action.upload)} isMenu>
              <Upload className={ICON_CLASS_SM} />
              {t(($) => $.file.action.upload)}
              <ChevronDown className="size-3 stroke-current stroke-2 opacity-60" />
            </ToolTextButton>
          </DropdownMenuPrimitive.Trigger>
          <DropdownMenuPrimitive.Portal>
            <DropdownMenuPrimitive.Content
              align="start"
              sideOffset={4}
              className="z-1000 min-w-44 rounded-lg border border-glass-border bg-glass-bg p-1 shadow-dropdown animate-menu-in"
            >
              <DropdownMenuPrimitive.Item
                className={MENU_ITEM_CLASS}
                onSelect={() => void openFilePicker()}
              >
                <Upload className="size-3.5 stroke-current stroke-2" />
                {t(($) => $.file.action.uploadFiles)}
              </DropdownMenuPrimitive.Item>
              <DropdownMenuPrimitive.Item
                className={MENU_ITEM_CLASS}
                onSelect={() => void openFolderPicker()}
              >
                <FolderUp className="size-3.5 stroke-current stroke-2" />
                {t(($) => $.file.action.uploadFolder)}
              </DropdownMenuPrimitive.Item>
            </DropdownMenuPrimitive.Content>
          </DropdownMenuPrimitive.Portal>
        </DropdownMenuPrimitive.Root>
      </div>

      <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />

      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <FileExplorerFilter
          value={filter.query}
          onChange={onQueryChange}
          onFocusList={onFocusList}
        />
        <FileKindFilter value={filter.kind} onChange={onKindChange} />
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {isSftp && (
          <>
            <Tooltip
              label={t(($) => $.terminal.title)}
              shortcut={formatCommandShortcut('terminal.toggle')}
            >
              <IconButton
                onClick={toggleTerminal}
                label={t(($) => $.terminal.title)}
                nativeTitle={false}
                isActive={terminalOpen}
                testId="toolbar-terminal"
              >
                <SquareTerminal className={ICON_CLASS} />
              </IconButton>
            </Tooltip>
            <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          </>
        )}

        {session && <FileSortControls connectionId={session.connectionId} isSftp={isSftp} />}
        {session && <FileViewControls connectionId={session.connectionId} />}
      </div>
    </div>
  )
}

export default FileExplorerToolbar
