import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULT_PERMISSIONS_WIDTH = 125
const DEFAULT_MODIFY_TIME_WIDTH = 175
const DEFAULT_NAME_WIDTH = 100
const DEFAULT_SIZE_WIDTH = 125
const DEFAULT_KIND_WIDTH = 100
const FIXED_COLUMNS_WIDTH = DEFAULT_PERMISSIONS_WIDTH
const GAP_WIDTH = 6
const MIN_COLUMN_WIDTH = 50
const SCROLLBAR_WIDTH = 17
/**
 * 列数与列间隙数。除 kind 列外，SFTP 固定列 3（size/permissions/owner），总列 6；
 * 其余协议固定列 1（size），总列 4。间隙数恒等于列数。
 */
const SFTP_COLUMN_COUNTS = { fixedColumns: 3, gaps: 6 } as const
const DEFAULT_COLUMN_COUNTS = { fixedColumns: 1, gaps: 4 } as const

const columnCountsOf = (isSftp: boolean) => (isSftp ? SFTP_COLUMN_COUNTS : DEFAULT_COLUMN_COUNTS)

export interface ColumnWidths {
  name: number
  permissions: number
  owner: number
  kind: number
  size: number
  modifyTime: number
}

interface UseColumnResizingOptions {
  isSftp: boolean
  initialWidths?: Partial<ColumnWidths>
}

interface UseColumnResizingReturn {
  columnWidths: ColumnWidths
  actualColumnWidths: ColumnWidths
  hasUserResized: boolean
  handleResizeStart: (column: string, x: number, width: number) => void
  containerRef: React.RefObject<HTMLDivElement | null>
  resetColumnWidths: () => void
}

const DEFAULT_WIDTHS: ColumnWidths = {
  name: DEFAULT_NAME_WIDTH,
  permissions: DEFAULT_PERMISSIONS_WIDTH,
  owner: DEFAULT_PERMISSIONS_WIDTH,
  kind: DEFAULT_KIND_WIDTH,
  size: DEFAULT_SIZE_WIDTH,
  modifyTime: DEFAULT_MODIFY_TIME_WIDTH,
}

function computeColumnWidths(
  containerWidth: number,
  scrollbarWidth: number,
  isSftp: boolean,
): ColumnWidths {
  const { fixedColumns, gaps } = columnCountsOf(isSftp)
  const permissionsWidth = isSftp ? FIXED_COLUMNS_WIDTH : 0
  const ownerWidth = isSftp ? FIXED_COLUMNS_WIDTH : 0

  const totalFixedWidth =
    FIXED_COLUMNS_WIDTH * fixedColumns +
    DEFAULT_KIND_WIDTH +
    DEFAULT_MODIFY_TIME_WIDTH +
    GAP_WIDTH * gaps
  const nameWidth = Math.max(DEFAULT_NAME_WIDTH, containerWidth - totalFixedWidth - scrollbarWidth)

  return {
    ...DEFAULT_WIDTHS,
    name: nameWidth,
    permissions: permissionsWidth,
    owner: ownerWidth,
  }
}

export function computeTotalWidth(widths: ColumnWidths, isSftp: boolean): number {
  const { gaps } = columnCountsOf(isSftp)
  return (
    widths.name +
    widths.permissions +
    widths.owner +
    widths.kind +
    widths.size +
    widths.modifyTime +
    GAP_WIDTH * gaps
  )
}

export function useColumnResizing(options: UseColumnResizingOptions): UseColumnResizingReturn {
  const { isSftp, initialWidths } = options

  const containerRef = useRef<HTMLDivElement>(null)
  const [columnWidths, setColumnWidths] = useState<ColumnWidths>({
    ...DEFAULT_WIDTHS,
    ...initialWidths,
  })
  const [hasUserResized, setHasUserResized] = useState(false)
  const [resizingColumn, setResizingColumn] = useState<string | null>(null)
  const [resizeStartX, setResizeStartX] = useState(0)
  const [resizeStartWidth, setResizeStartWidth] = useState(0)
  const [containerWidth, setContainerWidth] = useState<number | undefined>(undefined)

  const handleResizeStart = (column: string, x: number, width: number) => {
    setHasUserResized(true)
    setResizingColumn(column)
    setResizeStartX(x)
    setResizeStartWidth(width)
  }

  useEffect(() => {
    if (!resizingColumn) return

    const onMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - resizeStartX
      const newWidth = resizeStartWidth + deltaX
      setColumnWidths((prev) => ({
        ...prev,
        [resizingColumn]: Math.max(MIN_COLUMN_WIDTH, newWidth),
      }))
    }
    const onMouseUp = () => {
      setResizingColumn(null)
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)

    return () => {
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }
  }, [resizingColumn, resizeStartX, resizeStartWidth])

  const actualColumnWidths = (() => {
    if (!containerWidth || hasUserResized) {
      return columnWidths
    }

    const gapWidth = GAP_WIDTH
    const { gaps } = columnCountsOf(isSftp)
    const otherColumnsWidth =
      columnWidths.name +
      columnWidths.permissions +
      columnWidths.owner +
      columnWidths.kind +
      columnWidths.size +
      gapWidth * gaps
    const actualModifyTimeWidth = Math.max(
      columnWidths.modifyTime,
      containerWidth - otherColumnsWidth,
    )

    return {
      ...columnWidths,
      modifyTime: actualModifyTimeWidth,
    }
  })()

  useEffect(() => {
    if (!containerRef.current) return

    const doCalculate = (width?: number) => {
      const container = containerRef.current
      const containerWidth = width ?? container?.offsetWidth
      if (!containerWidth || !container) return

      const currentScrollbarWidth = container.offsetWidth - container.clientWidth
      const scrollbarWidth = Math.max(currentScrollbarWidth, SCROLLBAR_WIDTH)
      setColumnWidths(computeColumnWidths(containerWidth, scrollbarWidth, isSftp))
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const entryWidth = (entry.target as HTMLElement).offsetWidth
        setContainerWidth(entryWidth)
        if (!hasUserResized) {
          doCalculate(entryWidth)
        }
      }
    })

    resizeObserver.observe(containerRef.current)

    requestAnimationFrame(() => {
      const width = containerRef.current?.offsetWidth
      setContainerWidth(width)
      doCalculate(width)
    })

    return () => resizeObserver.disconnect()
  }, [hasUserResized, isSftp])

  const resetColumnWidths = useCallback(() => {
    setHasUserResized(false)
    const container = containerRef.current
    const width = container?.offsetWidth
    if (!width || !container) return

    const currentScrollbarWidth = container.offsetWidth - container.clientWidth
    const scrollbarWidth = Math.max(currentScrollbarWidth, SCROLLBAR_WIDTH)
    setColumnWidths(computeColumnWidths(width, scrollbarWidth, isSftp))
  }, [isSftp])

  return {
    columnWidths,
    actualColumnWidths,
    hasUserResized,
    handleResizeStart,
    containerRef,
    resetColumnWidths,
  }
}
