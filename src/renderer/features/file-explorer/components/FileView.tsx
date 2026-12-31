import { Upload } from 'lucide-react'
import { ContextMenu as ContextMenuPrimitive } from 'radix-ui'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  FILE_TYPE,
  FILE_VIEW_LAYOUT,
  FOLDER_ORDER,
  MAX_LIST_ENTRIES,
  PROTOCOL,
  type FileExplorerSortField,
} from '@shared/constants/index.js'
import { type FileInfo } from '@shared/types/index.js'
import { fileKindOf, isPlayableMediaFile, isViewableImageFile } from '@shared/utils/index.js'
import { useVariableVirtualRows } from '../../../hooks/use-virtual-rows.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import { toggleSortOrder } from '../../../utils/sort-utils.js'
import { getSharedThumbnailService } from '../../../utils/thumbnail-service.js'
import { useConnectionStore } from '../../session/stores/connection.js'
import { useSessionStore } from '../../session/stores/session.js'
import { useFileExplorerTransferActions } from '../contexts/transfer-actions.js'
import {
  useColumnResizing,
  useConnectionBookmarks,
  useCopyPath,
  useDirectoryList,
  useDirectoryNavigation,
  useElementWidth,
  useFileCopyMove,
  useFileDragMove,
  useFileDragSelect,
  useFileDropUpload,
  useFileListKeyboard,
  useFileListState,
  useGroupCollapse,
  usePlayerPlayback,
  useSelection,
} from '../hooks/index.js'
import {
  selectColumnWidths,
  selectFileViewPreferences,
  useFileViewPreferencesStore,
} from '../stores/view-preferences.js'
import { FILE_DATA_SELECTOR, FILE_DATASET_KEY } from '../utils/data-attributes.js'
import { EMPTY_DIRECTORY_FILTER, type DirectoryFilter } from '../utils/directory-filter.js'
import { directoryScopeKey } from '../utils/directory-scope.js'
import { applyGroupCollapse, groupFiles, resolveGroupField } from '../utils/file-group.js'
import { fileKindLabelOf } from '../utils/file-kind-label.js'
import { resolveSortField, sortFiles } from '../utils/file-sort.js'
import { computeFileViewGeometry } from '../virtualization/layout.js'
import { buildFileViewRows, toDragSelectRows } from '../virtualization/rows.js'
import FileDetails from './FileDetails.js'
import FileDetailsHeader from './FileDetailsHeader.js'
import FileExplorerDialogs from './FileExplorerDialogs.js'
import FileExplorerStatusBar from './FileExplorerStatusBar.js'
import FileIcons from './FileIcons.js'
import { FileViewEmpty, FileViewError, FileViewLoading } from './FileViewStates.js'

interface FileViewProps {
  sessionId: string
  currentPath: string
  /** 当前目录过滤条件；不传表示不过滤 */
  filter?: DirectoryFilter | undefined
  /** 清除当前目录过滤（Esc 层级与空状态按钮共同调用）。 */
  onClearFilter?: (() => void) | undefined
  /** 打开新建文件夹对话框；由上层单一入口持有状态。 */
  onRequestNewFolder?: (() => void) | undefined
  /** 把“聚焦文件列表”的能力注册给外部（工具栏/过滤框）。 */
  registerFocusList?: ((focus: (() => void) | null) => void) | undefined
}

/** 日期相对分组需要“当前时间”；集中在此处读取，调用方传入 useMemo 保持一次渲染内稳定。 */
function readGroupingNow(): number {
  return Date.now()
}

export const FileView = ({
  sessionId,
  currentPath,
  filter = EMPTY_DIRECTORY_FILTER,
  onClearFilter,
  onRequestNewFolder,
  registerFocusList,
}: FileViewProps) => {
  const { query, kind } = filter
  const { t } = useTranslation()
  const sessions = useSessionStore((state) => state.sessions)
  const connections = useConnectionStore((state) => state.connections)
  const session = sessions.find((s) => s.sessionId === sessionId)
  const viewPreferences = useFileViewPreferencesStore((state) =>
    selectFileViewPreferences(state, session?.connectionId),
  )
  const updatePreferences = useFileViewPreferencesStore((state) => state.update)
  const setColumnWidths = useFileViewPreferencesStore((state) => state.setColumnWidths)
  const storedColumnWidths = useFileViewPreferencesStore((state) =>
    selectColumnWidths(state, session?.connectionId),
  )
  const { layout, rowDensity, iconSize, sortBy, sortOrder, folderOrder, groupBy } = viewPreferences
  const showHiddenFiles = useUiStore((state) => state.showHiddenFiles)
  const connection = connections.find((c) => c.id === session?.connectionId)
  const isSftp = connection?.protocol === PROTOCOL.SFTP
  const isS3 = connection?.protocol === PROTOCOL.S3
  const { startMixedUpload } = useFileExplorerTransferActions()
  const { isDragOver, handleDragOver, handleDragLeave, handleDrop } = useFileDropUpload(
    (filePaths, folderPaths) => {
      void startMixedUpload(filePaths, folderPaths, sessionId, currentPath)
    },
  )
  const thumbnailService = getSharedThumbnailService()

  /** 每个目录各自记住「加载更多」翻了几页，回来时不必从头再列。 */
  const [listPages, setListPages] = useState<Record<string, number>>({})
  const pageKey = directoryScopeKey(sessionId, currentPath)
  const listPageCount = listPages[pageKey] ?? 1
  const listLimit = listPageCount * MAX_LIST_ENTRIES

  const { files, isLoading, isFetching, error, refetch } = useDirectoryList(
    sessionId,
    currentPath,
    listLimit,
  )
  const listState = useFileListState() // 隐藏文件在排序前就滤掉：条目数、截断提示、框选、状态栏都只认可见项。
  const visibleFiles = useMemo(
    () => (showHiddenFiles ? files : files.filter((file) => !file.isHidden)),
    [files, showHiddenFiles],
  )
  // 过滤插在隐藏文件之后、排序之前：名称与类型筛选叠加，条目数、截断提示、框选都只认可见项。
  const normalizedQuery = query.trim().toLowerCase()
  const highlightQuery = query.trim()
  const isFiltering = highlightQuery !== '' || kind !== undefined
  const matchedFiles = useMemo(
    () =>
      visibleFiles.filter((file) => {
        if (kind !== undefined && fileKindOf(file) !== kind) return false
        if (normalizedQuery === '') return true
        return file.name.toLowerCase().includes(normalizedQuery)
      }),
    [kind, normalizedQuery, visibleFiles],
  )
  const effectiveSortBy = resolveSortField(sortBy, isSftp)
  const groupField = resolveGroupField(groupBy, effectiveSortBy, isSftp)
  const groupingEnabled = groupField !== null
  const collapseScopeKey =
    groupField === null ? '' : directoryScopeKey(sessionId, currentPath, groupField)
  const { collapsedKeys, toggleGroup } = useGroupCollapse(collapseScopeKey)
  const sortFolderOrder = groupingEnabled ? FOLDER_ORDER.MIXED : folderOrder
  const sortedFiles = useMemo(
    () =>
      sortFiles(matchedFiles, {
        sortBy: effectiveSortBy,
        sortOrder,
        folderOrder: sortFolderOrder,
      }),
    [matchedFiles, effectiveSortBy, sortOrder, sortFolderOrder],
  )
  const groupedFiles = useMemo(
    () =>
      groupFiles(sortedFiles, {
        groupField,
        sortOrder,
        folderOrder,
        now: readGroupingNow(),
        labels: {
          kind: (kind) => fileKindLabelOf(t, kind),
          other: t(($) => $.fileView.groupOther),
          unknownDate: t(($) => $.fileView.unknownDate),
          today: t(($) => $.fileView.groupToday),
          yesterday: t(($) => $.fileView.groupYesterday),
          thisWeek: t(($) => $.fileView.groupThisWeek),
          lastWeek: t(($) => $.fileView.groupLastWeek),
          thisMonth: t(($) => $.fileView.groupThisMonth),
          lastMonth: t(($) => $.fileView.groupLastMonth),
          thisYear: t(($) => $.fileView.groupThisYear),
          future: t(($) => $.fileView.groupFuture),
          year: (year) => t(($) => $.fileView.groupYear, { year }),
          sizeEmpty: t(($) => $.fileView.sizeEmpty),
          sizeTiny: t(($) => $.fileView.sizeTiny),
          sizeSmall: t(($) => $.fileView.sizeSmall),
          sizeMedium: t(($) => $.fileView.sizeMedium),
          sizeLarge: t(($) => $.fileView.sizeLarge),
          sizeHuge: t(($) => $.fileView.sizeHuge),
          sizeGigantic: t(($) => $.fileView.sizeGigantic),
        },
      }),
    [sortedFiles, groupField, sortOrder, folderOrder, t],
  )
  const grouping = useMemo(
    () => applyGroupCollapse(groupedFiles, collapsedKeys),
    [groupedFiles, collapsedKeys],
  )
  const displayFiles = grouping.files
  const handleSort = (column: FileExplorerSortField) => {
    if (!session) return
    const { sortField, sortOrder: nextOrder } = toggleSortOrder(effectiveSortBy, sortOrder, column)
    updatePreferences(session.connectionId, { sortBy: sortField, sortOrder: nextOrder })
  }
  const selection = useSelection(displayFiles)
  const dragMove = useFileDragMove(sessionId, selection)
  const clearSelection = selection.clear
  const copyMove = useFileCopyMove(sessionId)
  const { copyPaths } = useCopyPath()
  const { bookmarkedPaths } = useConnectionBookmarks(sessionId)

  const { columnWidths, handleResizeStart, containerRef } = useColumnResizing({
    isSftp,
    initialWidths: storedColumnWidths,
    onWidthsCommit: (widths) => {
      if (session) setColumnWidths(session.connectionId, widths)
    },
  })
  const listElementRef = useRef<HTMLDivElement | null>(null)
  const setListElement = useCallback(
    (node: HTMLDivElement | null) => {
      listElementRef.current = node
      containerRef(node)
    },
    [containerRef],
  )
  const { play: playMedia } = usePlayerPlayback(sessionId, connection?.protocol)
  const { handleDoubleClick, handleParentDirectory } = useDirectoryNavigation(
    sessionId,
    currentPath,
    selection.clear,
  )

  const scrollRef = useRef<HTMLDivElement>(null)
  const containerWidth = useElementWidth(scrollRef)
  const geometry = computeFileViewGeometry({
    layout,
    rowDensity,
    iconSize,
    containerWidth,
  })
  const rowsLayout = useMemo(
    () =>
      buildFileViewRows({
        files: displayFiles,
        groups: grouping.groups,
        showGroupHeaders: groupingEnabled,
        layout,
        columns: geometry.columns,
        rowHeight: geometry.rowHeight,
      }),
    [displayFiles, grouping.groups, groupingEnabled, layout, geometry.columns, geometry.rowHeight],
  )
  const { virtualItems, measure: measureRows } = useVariableVirtualRows({
    rowCount: rowsLayout.rows.length,
    estimateSize: (index) => rowsLayout.rows[index]?.height ?? geometry.rowHeight,
    scrollRef,
  })

  useLayoutEffect(() => {
    measureRows()
  }, [measureRows, rowsLayout])

  const cellWidth = geometry.columns > 0 ? containerWidth / geometry.columns : containerWidth
  const dragRows = useMemo(
    () => toDragSelectRows(rowsLayout.rows, cellWidth),
    [rowsLayout.rows, cellWidth],
  )

  const { isDragging, hasStartedDrag, dragSelection, handleMouseDown, getDragStyle } =
    useFileDragSelect({
      rows: dragRows,
      contentHeight: rowsLayout.totalHeight,
      scrollContainerRef: scrollRef,
      onDragStart: selection.clear,
      onDragSelect: (paths) => selection.replace(paths),
    })

  useEffect(() => {
    if (!registerFocusList) return
    const focus = () => {
      listElementRef.current?.focus({ preventScroll: true })
    }
    registerFocusList(focus)
    return () => registerFocusList(null)
  }, [registerFocusList])

  // 切 host / 切目录时清掉选择与滚动位置；过滤条件由选择裁剪处理，不再整体清空。
  useEffect(() => {
    clearSelection()
    if (typeof scrollRef.current?.scrollTo === 'function') {
      scrollRef.current.scrollTo({ top: 0 })
    }
  }, [sessionId, currentPath, clearSelection])

  // 进入目录后把焦点交给列表容器，方向键不必先点一次；改过滤词时不抢输入框焦点。
  useEffect(() => {
    listElementRef.current?.focus({ preventScroll: true })
  }, [sessionId, currentPath])

  useEffect(() => {
    const focusedPath = selection.focusedPath
    if (!focusedPath) return
    const nodes = scrollRef.current?.querySelectorAll<HTMLElement>(FILE_DATA_SELECTOR.PATH)
    const target = Array.from(nodes ?? []).find(
      (node) => node.dataset[FILE_DATASET_KEY.PATH] === focusedPath,
    )
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest' })
  }, [selection.focusedPath])

  const handleContextMenu = (file?: FileInfo) => {
    if (file) {
      if (!selection.isSelected(file.absolutePath)) {
        selection.select(file.absolutePath, { ctrl: false, shift: false })
      }
      listState.openContextMenu(
        selection.isSelected(file.absolutePath) ? selection.selectedEntries : [file],
        false,
      )
    } else {
      selection.clear()
      listState.openContextMenu([], true)
    }
  }

  const { viewableImages, playableMediaFiles } = useMemo(
    () => ({
      viewableImages: displayFiles.filter((file) => isViewableImageFile(file)),
      playableMediaFiles: displayFiles.filter((file) => isPlayableMediaFile(file)),
    }),
    [displayFiles],
  )

  const handleActivate = (file: FileInfo) => {
    if (file.type === FILE_TYPE.DIRECTORY) {
      handleDoubleClick(file)
      return
    }
    if (isViewableImageFile(file)) {
      listState.openImageViewer(file)
      return
    }
    if (isPlayableMediaFile(file)) {
      void playMedia(
        playableMediaFiles.map((entry) => entry.absolutePath),
        file.absolutePath,
      )
    }
  }

  const {
    typeAheadHint,
    handleKeyDown,
    handleCompositionStart,
    handleCompositionUpdate,
    handleCompositionEnd,
  } = useFileListKeyboard({
    files: displayFiles,
    selection,
    currentPath,
    isFilterActive: isFiltering,
    layout,
    columns: geometry.columns,
    rowHeight: geometry.rowHeight,
    scrollRef,
    listElementRef,
    actions: {
      clearFilter: onClearFilter,
      copyPath: (paths) => {
        void copyPaths(paths)
      },
      copy: copyMove.handleCopy,
      cut: copyMove.handleCut,
      paste: (targetPath) => {
        void copyMove.handlePaste(targetPath)
      },
      canPaste: copyMove.canPaste,
      deleteFiles: listState.openDeleteDialog,
      rename: listState.openRenameDialog,
      activate: handleActivate,
      parentDirectory: handleParentDirectory,
    },
  })

  if (!session) return null

  if (isLoading && files.length === 0) {
    return <FileViewLoading />
  }

  if (error && files.length === 0) {
    return <FileViewError error={resolveErrorMessage(t, error)} onRetry={() => void refetch()} />
  }

  const truncated = files.length >= listLimit
  // 框选松手前 selection 还没写回，用实时覆盖数，否则拖动时计数会滞后。
  const selectedCount = hasStartedDrag ? dragSelection.size : selection.selectedEntries.length
  // 文件夹不递归：只报数量，大小只累加文件。
  const selectedSize = selection.selectedEntries.reduce(
    (sum, file) => (file.type === FILE_TYPE.FILE ? sum + (file.size ?? 0) : sum),
    0,
  )
  const selectedFolderCount = selection.selectedEntries.filter(
    (file) => file.type === FILE_TYPE.DIRECTORY,
  ).length
  const singleSelection =
    !hasStartedDrag && selection.selectedEntries.length === 1
      ? selection.selectedEntries[0]
      : undefined

  return (
    <ContextMenuPrimitive.Root
      onOpenChange={(open) => {
        if (!open) listState.closeContextMenu()
      }}
    >
      <div
        className="flex flex-col h-full"
        style={{ width: '100%' }}
        data-testid="file-view"
        data-view-layout={layout}
      >
        {(isFetching || session.isOperating) && files.length > 0 && (
          <div className="h-0.5 bg-accent/10 shrink-0 overflow-hidden">
            <div className="h-full bg-accent animate-progress-indeterminate" />
          </div>
        )}
        {error && files.length > 0 && (
          <div
            data-testid="file-list-error"
            className="flex items-center gap-2 px-4 py-1.5 text-xs text-danger border-b border-border shrink-0"
          >
            <span className="min-w-0 flex-1 truncate">{resolveErrorMessage(t, error)}</span>
            <button
              type="button"
              data-testid="file-list-error-retry"
              onClick={() => void refetch()}
              className="shrink-0 text-accent hover:underline"
            >
              {t(($) => $.fileExplorerList.retry)}
            </button>
          </div>
        )}
        {truncated && (
          <div
            data-testid="file-list-truncated"
            className="flex items-center gap-2 px-4 py-1.5 text-xs text-text-muted border-b border-border shrink-0"
          >
            <span className="min-w-0 flex-1 truncate">
              {t(($) => $.fileExplorerList.truncated, { limit: listLimit })}
            </span>
            <button
              type="button"
              data-testid="file-list-load-more"
              onClick={() => setListPages((prev) => ({ ...prev, [pageKey]: listPageCount + 1 }))}
              className="shrink-0 text-accent hover:underline"
            >
              {t(($) => $.fileExplorerList.loadMore)}
            </button>
          </div>
        )}
        <ContextMenuPrimitive.Trigger asChild>
          <div
            ref={setListElement}
            tabIndex={0}
            className="flex-1 min-h-10 relative overflow-hidden focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:-outline-offset-2"
            onContextMenu={(e) => {
              const target = e.target as HTMLElement
              if (!target.closest(FILE_DATA_SELECTOR.ITEM)) {
                handleContextMenu()
              }
            }}
            onMouseDown={handleMouseDown}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onKeyDown={handleKeyDown}
            onCompositionStart={handleCompositionStart}
            onCompositionUpdate={handleCompositionUpdate}
            onCompositionEnd={handleCompositionEnd}
          >
            {typeAheadHint !== '' && (
              <div
                data-testid="type-ahead-hint"
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute right-3 top-3 z-20 rounded-md border border-border bg-surface px-2 py-1 text-xs text-text shadow-sm"
              >
                {typeAheadHint}
              </div>
            )}
            {isDragOver && (
              <div className="absolute inset-0 z-50 flex items-center justify-center bg-accent/5 border-2 border-dashed border-accent rounded pointer-events-none">
                <div className="flex flex-col items-center gap-2 text-accent">
                  <Upload className="size-8 stroke-current stroke-2" />
                  <span className="text-sm font-medium">{t(($) => $.file.dropToUpload)}</span>
                </div>
              </div>
            )}
            <div className="flex flex-col h-full">
              {layout === FILE_VIEW_LAYOUT.DETAILS && (
                <FileDetailsHeader
                  columnWidths={columnWidths}
                  sortBy={effectiveSortBy}
                  sortOrder={sortOrder}
                  onSort={handleSort}
                  onResizeStart={handleResizeStart}
                  isSftp={isSftp}
                />
              )}

              {rowsLayout.rows.length === 0 ? (
                <FileViewEmpty
                  filtered={isFiltering}
                  onClearFilter={onClearFilter}
                  onNewFolder={onRequestNewFolder}
                />
              ) : (
                <div className="flex-1 min-h-0 relative">
                  {layout === FILE_VIEW_LAYOUT.ICONS ? (
                    <FileIcons
                      sessionId={sessionId}
                      thumbnailService={thumbnailService}
                      rows={rowsLayout.rows}
                      virtualRows={virtualItems}
                      totalHeight={rowsLayout.totalHeight}
                      columns={geometry.columns}
                      iconSize={iconSize}
                      selection={selection}
                      dragSelection={dragSelection}
                      cutSelection={copyMove.cutPaths}
                      bookmarkedPaths={bookmarkedPaths}
                      dragMove={dragMove}
                      highlightQuery={highlightQuery}
                      scrollRef={scrollRef}
                      containerWidth={containerWidth}
                      onActivate={handleActivate}
                      onContextMenu={handleContextMenu}
                      onToggleGroup={toggleGroup}
                      onMouseDown={handleMouseDown}
                    />
                  ) : (
                    <FileDetails
                      sessionId={sessionId}
                      thumbnailService={thumbnailService}
                      rows={rowsLayout.rows}
                      virtualRows={virtualItems}
                      totalHeight={rowsLayout.totalHeight}
                      columnWidths={columnWidths}
                      isSftp={isSftp}
                      selection={selection}
                      dragSelection={dragSelection}
                      cutSelection={copyMove.cutPaths}
                      bookmarkedPaths={bookmarkedPaths}
                      dragMove={dragMove}
                      highlightQuery={highlightQuery}
                      scrollRef={scrollRef}
                      onActivate={handleActivate}
                      onContextMenu={handleContextMenu}
                      onToggleGroup={toggleGroup}
                      onMouseDown={handleMouseDown}
                    />
                  )}
                  {isDragging && hasStartedDrag && (
                    <div
                      className="absolute pointer-events-none z-100 rounded-sm border-[1.5px] border-accent bg-accent-light"
                      style={getDragStyle()}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </ContextMenuPrimitive.Trigger>

        <FileExplorerStatusBar
          currentPath={currentPath}
          onNavigate={handleParentDirectory}
          selectedCount={selectedCount}
          selectedSize={selectedSize}
          selectedFolderCount={selectedFolderCount}
          singleSelection={singleSelection}
          visibleCount={displayFiles.length}
          listedCount={files.length}
          isFiltering={isFiltering}
          sessionId={sessionId}
          protocol={connection?.protocol}
        />

        <FileExplorerDialogs
          sessionId={sessionId}
          currentPath={currentPath}
          listState={listState}
          copyMove={copyMove}
          protocol={connection?.protocol}
          isSftp={isSftp}
          isS3={isS3}
          imageViewerFiles={viewableImages}
          playableMediaFiles={playableMediaFiles}
          onRequestNewFolder={onRequestNewFolder}
          onClearSelection={selection.clear}
        />
      </div>
    </ContextMenuPrimitive.Root>
  )
}

export default FileView
