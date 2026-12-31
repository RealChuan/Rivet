import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  type FileExplorerSortField,
  SORT_ORDER,
  type SortOrderWithDirection,
} from '@shared/constants/index.js'
import type { ColumnWidths } from '../hooks/use-column-resizing.js'
import { cn } from '../../../utils/index.js'
import { FILE_LIST_HEADER_ATTR } from '../utils/data-attributes.js'

interface FileDetailsHeaderProps {
  columnWidths: ColumnWidths
  sortBy: FileExplorerSortField
  sortOrder: SortOrderWithDirection
  onSort: (column: FileExplorerSortField) => void
  onResizeStart: (column: string, x: number, width: number) => void
  isSftp?: boolean
}

const RESIZER_GAP = 10

interface SortIconProps {
  sortBy: FileExplorerSortField
  sortOrder: SortOrderWithDirection
  column: string
}

const SortIcon = ({ sortBy, sortOrder, column }: SortIconProps) => {
  if (sortBy !== column) return null
  return (
    <ChevronDown
      className={cn(
        'size-4 shrink-0 stroke-accent stroke-2',
        sortOrder === SORT_ORDER.ASC && 'rotate-180',
      )}
    />
  )
}

interface ColumnResizerProps {
  column: string
  columnWidths: ColumnWidths
  onResizeStart: (column: string, x: number, width: number) => void
}

const ColumnResizer = ({ column, columnWidths, onResizeStart }: ColumnResizerProps) => (
  <div
    onMouseDown={(e) => {
      e.preventDefault()
      onResizeStart(column, e.clientX, columnWidths[column as keyof ColumnWidths])
    }}
    className={`
      w-1.5 cursor-col-resize flex items-center justify-center
      select-none hover:bg-border transition-colors
    `}
  >
    <div className="w-0.5 h-4 bg-text-muted/50 rounded" />
  </div>
)

interface ColumnHeaderProps {
  column: FileExplorerSortField
  label: string
  isFirst?: boolean
  isLast?: boolean
  columnWidths: ColumnWidths
  sortBy: FileExplorerSortField
  sortOrder: SortOrderWithDirection
  onSort: (column: FileExplorerSortField) => void
  onResizeStart: (column: string, x: number, width: number) => void
}

const ColumnHeader = ({
  column,
  label,
  isFirst = false,
  isLast = false,
  columnWidths,
  sortBy,
  sortOrder,
  onSort,
  onResizeStart,
}: ColumnHeaderProps) => {
  return (
    <>
      <div style={{ width: columnWidths[column] }}>
        <button
          onClick={() => onSort(column)}
          className={`
            flex items-center gap-2 h-full text-xs font-semibold text-text-muted
            uppercase tracking-[0.5px] bg-transparent border-none overflow-hidden
            hover:text-text transition-colors justify-start
            focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2
            ${isFirst ? 'px-2.5' : 'pl-2.5'}
          `}
          style={{ width: isLast ? columnWidths[column] : columnWidths[column] - RESIZER_GAP }}
        >
          <span className="min-w-0 truncate">{label}</span>
          <SortIcon sortBy={sortBy} sortOrder={sortOrder} column={column} />
        </button>
      </div>
      {!isLast && (
        <ColumnResizer column={column} columnWidths={columnWidths} onResizeStart={onResizeStart} />
      )}
    </>
  )
}

export const FileDetailsHeader = ({
  columnWidths,
  sortBy,
  sortOrder,
  onSort,
  onResizeStart,
  isSftp = false,
}: FileDetailsHeaderProps) => {
  const { t } = useTranslation()

  return (
    <div
      {...FILE_LIST_HEADER_ATTR}
      className="flex items-center h-8 border-b border-border bg-transparent shrink-0 select-none"
    >
      <ColumnHeader
        column="name"
        label={t(($) => $.fileExplorerList.name)}
        isFirst
        columnWidths={columnWidths}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={onSort}
        onResizeStart={onResizeStart}
      />
      {isSftp && (
        <>
          <ColumnHeader
            column="permissions"
            label={t(($) => $.fileExplorerList.permissions)}
            columnWidths={columnWidths}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSort={onSort}
            onResizeStart={onResizeStart}
          />
          <ColumnHeader
            column="owner"
            label={t(($) => $.fileExplorerList.owner)}
            columnWidths={columnWidths}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSort={onSort}
            onResizeStart={onResizeStart}
          />
        </>
      )}
      <ColumnHeader
        column="kind"
        label={t(($) => $.fileExplorerList.type)}
        columnWidths={columnWidths}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={onSort}
        onResizeStart={onResizeStart}
      />
      <ColumnHeader
        column="size"
        label={t(($) => $.fileExplorerList.size)}
        columnWidths={columnWidths}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={onSort}
        onResizeStart={onResizeStart}
      />
      <ColumnHeader
        column="modifyTime"
        label={t(($) => $.fileExplorerList.dateModified)}
        isLast
        columnWidths={columnWidths}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={onSort}
        onResizeStart={onResizeStart}
      />
    </div>
  )
}

export default FileDetailsHeader
