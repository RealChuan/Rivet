import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULT_PERMISSIONS_WIDTH = 115
const DEFAULT_MODIFY_TIME_WIDTH = 160
const DEFAULT_NAME_WIDTH = 100
const DEFAULT_SIZE_WIDTH = 90
const DEFAULT_KIND_WIDTH = 95
const FIXED_COLUMNS_WIDTH = DEFAULT_PERMISSIONS_WIDTH
const GAP_WIDTH = 6
const MIN_COLUMN_WIDTH = 50
const MAX_STORED_WIDTH = 4000
/**
 * 渲染出的列间空隙数（每两列之间一个 1.5 单位间距）：
 * SFTP 共 6 列 → 5 个空隙；其余协议共 4 列 → 3 个空隙。
 */
const SFTP_COLUMN_GAPS = 5
const DEFAULT_COLUMN_GAPS = 3

const columnGapsOf = (isSftp: boolean) => (isSftp ? SFTP_COLUMN_GAPS : DEFAULT_COLUMN_GAPS)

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
  initialWidths?: Partial<ColumnWidths> | undefined
  onWidthsCommit?: ((widths: ColumnWidths) => void) | undefined
}

interface UseColumnResizingReturn {
  columnWidths: ColumnWidths
  handleResizeStart: (column: string, x: number, width: number) => void
  /** 回调 ref：节点可能在加载完成后才挂载，必须通过回调通知以便重新测量。 */
  containerRef: (node: HTMLDivElement | null) => void
}

const DEFAULT_WIDTHS: ColumnWidths = {
  name: DEFAULT_NAME_WIDTH,
  permissions: DEFAULT_PERMISSIONS_WIDTH,
  owner: DEFAULT_PERMISSIONS_WIDTH,
  kind: DEFAULT_KIND_WIDTH,
  size: DEFAULT_SIZE_WIDTH,
  modifyTime: DEFAULT_MODIFY_TIME_WIDTH,
}

/** 可用宽度已由调用方取为列表滚动容器内容宽度（已排除滚动条），不再预留估算的滚动条。 */
function computeColumnWidths(containerWidth: number, isSftp: boolean): ColumnWidths {
  const gaps = columnGapsOf(isSftp)
  const permissionsWidth = isSftp ? FIXED_COLUMNS_WIDTH : 0
  const ownerWidth = isSftp ? FIXED_COLUMNS_WIDTH : 0

  const totalNonNameWidth =
    permissionsWidth +
    ownerWidth +
    DEFAULT_KIND_WIDTH +
    DEFAULT_SIZE_WIDTH +
    DEFAULT_MODIFY_TIME_WIDTH +
    GAP_WIDTH * gaps
  const nameWidth = Math.max(DEFAULT_NAME_WIDTH, containerWidth - totalNonNameWidth)

  return {
    ...DEFAULT_WIDTHS,
    name: nameWidth,
    permissions: permissionsWidth,
    owner: ownerWidth,
  }
}

export function computeTotalWidth(widths: ColumnWidths, isSftp: boolean): number {
  const gaps = columnGapsOf(isSftp)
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

function isValidColumnWidth(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= MIN_COLUMN_WIDTH &&
    value <= MAX_STORED_WIDTH
  )
}

/** 存储的列宽可能来自旧版本或被手工改过；只接受合法数值，其余回落默认。 */
function initialColumnWidths(
  isSftp: boolean,
  stored: Partial<ColumnWidths> | undefined,
): ColumnWidths {
  const merged: ColumnWidths = { ...DEFAULT_WIDTHS }
  if (stored !== undefined) {
    for (const key of Object.keys(DEFAULT_WIDTHS) as (keyof ColumnWidths)[]) {
      const value = stored[key]
      if (isValidColumnWidth(value)) {
        merged[key] = value
      }
    }
  }
  if (!isSftp) {
    merged.permissions = 0
    merged.owner = 0
  }
  return merged
}

function hasValidStoredWidth(stored: Partial<ColumnWidths> | undefined): boolean {
  if (stored === undefined) return false
  return Object.values(stored).some(isValidColumnWidth)
}

export function useColumnResizing(options: UseColumnResizingOptions): UseColumnResizingReturn {
  const { isSftp, initialWidths, onWidthsCommit } = options

  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const setContainerNode = useCallback((node: HTMLDivElement | null) => {
    setContainer(node)
  }, [])
  const [columnWidths, setColumnWidths] = useState<ColumnWidths>(() =>
    initialColumnWidths(isSftp, initialWidths),
  )
  const [hasUserResized, setHasUserResized] = useState(() => hasValidStoredWidth(initialWidths))
  const [resizingColumn, setResizingColumn] = useState<string | null>(null)
  const [resizeStartX, setResizeStartX] = useState(0)
  const [resizeStartWidth, setResizeStartWidth] = useState(0)

  const columnWidthsRef = useRef(columnWidths)
  const onWidthsCommitRef = useRef(onWidthsCommit)
  const movedRef = useRef(false)

  useEffect(() => {
    columnWidthsRef.current = columnWidths
  }, [columnWidths])

  useEffect(() => {
    onWidthsCommitRef.current = onWidthsCommit
  }, [onWidthsCommit])

  const handleResizeStart = (column: string, x: number, width: number) => {
    movedRef.current = false
    setResizingColumn(column)
    setResizeStartX(x)
    setResizeStartWidth(width)
  }

  useEffect(() => {
    if (!resizingColumn) return

    const onMouseMove = (e: MouseEvent) => {
      movedRef.current = true
      const deltaX = e.clientX - resizeStartX
      const newWidth = resizeStartWidth + deltaX
      setColumnWidths((previous) => {
        const next = {
          ...previous,
          [resizingColumn]: Math.max(MIN_COLUMN_WIDTH, Math.min(MAX_STORED_WIDTH, newWidth)),
        }
        columnWidthsRef.current = next
        return next
      })
      setHasUserResized(true)
    }
    const onMouseUp = () => {
      setResizingColumn(null)
      if (movedRef.current) {
        movedRef.current = false
        onWidthsCommitRef.current?.(columnWidthsRef.current)
      }
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)

    return () => {
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }
  }, [resizingColumn, resizeStartX, resizeStartWidth])

  useEffect(() => {
    if (container === null) return

    // 以列表滚动容器（role=grid）的内容宽度为准：它排除了原生/自定义滚动条；
    // 加载中组件只渲染骨架屏，容器挂载发生在数据到达之后，因此依赖 container 状态重新测量。
    const measureAvailableWidth = (): number => {
      const grid = container.querySelector<HTMLElement>('[role="grid"]')
      return grid !== null ? grid.clientWidth : container.clientWidth
    }

    const apply = () => {
      if (hasUserResized) return
      const width = measureAvailableWidth()
      if (width > 0) setColumnWidths(computeColumnWidths(width, isSftp))
    }

    apply()
    const resizeObserver = new ResizeObserver(apply)
    resizeObserver.observe(container)
    const grid = container.querySelector<HTMLElement>('[role="grid"]')
    if (grid !== null) resizeObserver.observe(grid)
    return () => resizeObserver.disconnect()
  }, [container, hasUserResized, isSftp])

  return {
    columnWidths,
    handleResizeStart,
    containerRef: setContainerNode,
  }
}
