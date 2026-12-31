import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as SharedConstants from '@shared/constants/index.js'
import type {
  ConnectionConfig,
  FileInfo,
  FileViewPreferences,
  Session,
} from '@shared/types/index.js'
import {
  DEFAULT_FILE_VIEW_PREFERENCES,
  FILE_VIEW_LAYOUT,
  FOLDER_ORDER,
  GROUP_BY,
  ICON_SIZE,
  ROW_DENSITY,
  SORT_FIELD,
  SORT_ORDER,
  type FileKind,
} from '@shared/constants/index.js'
import type * as FileExplorerHooks from '../hooks/index.js'
import { imageApi, type imageApi as ImageApiType } from '../../../api/image.js'
import { createQueryClient } from '../../../api/query-client.js'
import { getSharedThumbnailService, thumbnailKeyOf } from '../../../utils/thumbnail-service.js'
import { TransferActionsContext } from '../contexts/transfer-actions.js'
import { clearGroupCollapseMemory } from '../hooks/use-group-collapse.js'
import { useBookmarkStore } from '../stores/bookmarks.js'
import { useFileViewPreferencesStore } from '../stores/view-preferences.js'
import { FileView } from './FileView.js'

const transferActions = {
  startUpload: vi.fn(),
  startMixedUpload: vi.fn(),
  startDownload: vi.fn(),
}

const mockUpdateCurrentPath = vi.fn()

let queryClient = createQueryClient()

const viewElement = (
  options: {
    filterQuery?: string
    filterKind?: FileKind
    currentPath?: string
    onClearFilter?: () => void
    onRequestNewFolder?: () => void
  } = {},
) => (
  <QueryClientProvider client={queryClient}>
    <TransferActionsContext value={transferActions}>
      <FileView
        sessionId="s1"
        currentPath={options.currentPath ?? '/'}
        filter={{ query: options.filterQuery ?? '', kind: options.filterKind }}
        onClearFilter={options.onClearFilter}
        onRequestNewFolder={options.onRequestNewFolder}
      />
    </TransferActionsContext>
  </QueryClientProvider>
)

const renderFileView = (
  options: {
    filterQuery?: string
    filterKind?: FileKind
    currentPath?: string
    onClearFilter?: () => void
    onRequestNewFolder?: () => void
  } = {},
) => render(viewElement(options))

const mockDirectory = {
  files: [] as FileInfo[],
  isLoading: false,
  isFetching: false,
  error: null as Error | null,
  refetch: vi.fn().mockResolvedValue(undefined),
}

const mockUi = {
  showHiddenFiles: false,
}

const setPreferences = (patch: Partial<FileViewPreferences>) => {
  useFileViewPreferencesStore.setState({
    preferences: { c1: { ...DEFAULT_FILE_VIEW_PREFERENCES, ...patch } },
  })
}

const mockDragSelection = new Set<string>()

const mockMpvPlayback = {
  play: vi.fn(),
  playWithPlayer: vi.fn(),
  configuredPlayers: [] as readonly string[],
  refreshConfiguredPlayers: vi.fn(),
  copyAddress: vi.fn(),
}

const mockCopyMove = {
  handleCopy: vi.fn(),
  handleCut: vi.fn(),
  handlePaste: vi.fn().mockResolvedValue({ success: true, value: undefined, error: null }),
  canPaste: false,
  cutPaths: new Set<string>(),
  handleCopyTo: vi.fn(),
  handleFastCopyTo: vi.fn(),
  handleMoveTo: vi.fn(),
  handleSelectTargetFolder: vi.fn(),
  handleConflictResolution: vi.fn(),
  targetFolderDialogOpen: false,
  conflictDialogOpen: false,
  conflicts: [],
  pendingOperation: null,
  pendingFiles: [],
  pendingTargetDir: null,
  closeTargetFolderDialog: vi.fn(),
  closeConflictDialog: vi.fn(),
}

const mockSessions: Session[] = [
  {
    sessionId: 's1',
    connectionId: 'c1',
    currentPath: '/',
    isConnected: true,
    isOperating: false,
  },
]

const mockConnections: ConnectionConfig[] = [
  { id: 'c1', name: 'srv', protocol: 'sftp', host: 'h', port: 22, username: 'u' },
]

vi.mock('@shared/constants/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof SharedConstants>()
  return { ...actual, MAX_LIST_ENTRIES: 2 }
})

vi.mock('../../../api/image.js', async (importOriginal) => {
  const actual = await importOriginal<{ imageApi: typeof ImageApiType }>()
  return {
    imageApi: {
      ...actual.imageApi,
      getThumbnail: vi.fn(() => Promise.resolve(null)),
      putThumbnail: vi.fn(() => Promise.resolve()),
    },
  }
})

vi.mock('../../../api/config.js', () => ({
  configApi: {
    get: vi.fn(() => Promise.resolve(null)),
    set: vi.fn(() => Promise.resolve()),
  },
}))

vi.mock('../../session/stores/session.js', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      sessions: mockSessions,
      updateCurrentPath: mockUpdateCurrentPath,
      setOperating: vi.fn(),
    }),
}))

vi.mock('../../session/stores/connection.js', () => ({
  useConnectionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ connections: mockConnections }),
}))

vi.mock('../../../stores/index.js', () => ({
  useUiStore: (selector: (state: typeof mockUi) => unknown) => selector(mockUi),
}))

vi.mock('../hooks/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof FileExplorerHooks>()
  return {
    ...actual,
    useDirectoryList: () => mockDirectory,
    usePlayerPlayback: () => mockMpvPlayback,
    useDirectoryInvalidation: () => ({
      invalidateSession: vi.fn(),
      markSessionStale: vi.fn(),
      invalidatePath: vi.fn(),
    }),
    useElementWidth: () => 800,
    useColumnResizing: () => ({
      columnWidths: {
        name: 300,
        permissions: 100,
        owner: 100,
        kind: 100,
        size: 100,
        modifyTime: 150,
      },
      handleResizeStart: vi.fn(),
      containerRef: () => undefined,
    }),
    useFileDragMove: () => ({
      draggingPaths: new Set<string>(),
      dropTarget: null,
      beginDrag: vi.fn(),
      endDrag: vi.fn(),
      dragOver: vi.fn(),
      dragLeave: vi.fn(),
      dropOn: vi.fn(),
    }),
    useFileDragSelect: () => ({
      isDragging: false,
      hasStartedDrag: false,
      dragSelection: mockDragSelection,
      handleMouseDown: vi.fn(),
      getDragStyle: () => ({}),
    }),
  }
})

vi.mock('../hooks/use-file-copy-move.js', () => ({
  useFileCopyMove: () => mockCopyMove,
}))

vi.mock('../../../hooks/use-virtual-rows.js', () => ({
  useVariableVirtualRows: ({ rowCount }: { rowCount: number }) => ({
    virtualItems: Array.from({ length: rowCount }, (_, index) => ({
      index,
      start: 0,
      size: 0,
      key: index,
      end: 0,
      lane: 0,
    })),
    totalSize: 0,
    measure: vi.fn(),
  }),
}))

vi.mock('./FileExplorerDialogs.js', () => ({ default: () => null }))
vi.mock('./ParentDirectoryButton.js', () => ({ default: () => null }))

const FILE: FileInfo = {
  name: 'docs',
  type: 'directory',
  size: 0,
  modifyTime: 0,
  absolutePath: '/docs',
  isHidden: false,
}

const cellByName = (name: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-file-item="${name}"]`)

beforeEach(() => {
  queryClient = createQueryClient()
  mockDirectory.files = [FILE]
  mockDirectory.isLoading = false
  mockDirectory.error = null
  useFileViewPreferencesStore.setState({ preferences: {}, columnWidths: {} })
  mockUi.showHiddenFiles = false
  mockDragSelection.clear()
  mockCopyMove.canPaste = false
  mockCopyMove.cutPaths = new Set()
  mockUpdateCurrentPath.mockClear()
  mockMpvPlayback.play.mockClear()
  mockMpvPlayback.copyAddress.mockClear()
  useBookmarkStore.setState({ bookmarks: {} })
  clearGroupCollapseMemory()
  getSharedThumbnailService().dispose()
  vi.mocked(imageApi.getThumbnail).mockReset()
  vi.mocked(imageApi.getThumbnail).mockResolvedValue(null)
  vi.mocked(imageApi.putThumbnail).mockReset()
  vi.mocked(imageApi.putThumbnail).mockResolvedValue()
})

describe('FileView', () => {
  it('有数据时按行渲染列表', () => {
    renderFileView()

    expect(screen.getByRole('grid')).not.toBeNull()
    expect(screen.getByText('docs')).not.toBeNull()
  })

  it('首次加载时显示骨架屏', () => {
    mockDirectory.files = []
    mockDirectory.isLoading = true

    const { container } = renderFileView()

    expect(container.querySelectorAll('.animate-skeleton-shimmer').length).toBeGreaterThan(0)
  })

  it('点击条目后 aria-selected 为 true', async () => {
    renderFileView()

    await userEvent.click(screen.getByText('docs'))

    expect(cellByName('docs')?.getAttribute('aria-selected')).toBe('true')
  })

  it('框选进行中列表条目即时高亮', () => {
    mockDirectory.files = [
      { ...FILE, name: 'a.txt', type: 'file', absolutePath: '/a.txt' },
      { ...FILE, name: 'b.txt', type: 'file', absolutePath: '/b.txt' },
    ]
    mockDragSelection.add('/b.txt')

    renderFileView()

    expect(cellByName('a.txt')?.getAttribute('aria-selected')).toBe('false')
    expect(cellByName('b.txt')?.getAttribute('aria-selected')).toBe('true')
  })

  it('框选进行中图标布局条目即时高亮', () => {
    setPreferences({ layout: FILE_VIEW_LAYOUT.ICONS })
    mockDirectory.files = [
      { ...FILE, name: 'a.txt', type: 'file', absolutePath: '/a.txt' },
      { ...FILE, name: 'b.txt', type: 'file', absolutePath: '/b.txt' },
    ]
    mockDragSelection.add('/a.txt')

    renderFileView()

    expect(cellByName('a.txt')?.getAttribute('aria-selected')).toBe('true')
    expect(cellByName('b.txt')?.getAttribute('aria-selected')).toBe('false')
  })

  it('切换到图标布局后选中项保持', async () => {
    renderFileView()
    await userEvent.click(screen.getByText('docs'))

    act(() => {
      setPreferences({ layout: FILE_VIEW_LAYOUT.ICONS })
    })

    await waitFor(() => expect(cellByName('docs')?.getAttribute('aria-selected')).toBe('true'))
  })

  it('详细信息布局下方向键移动选中项', async () => {
    mockDirectory.files = [FILE, { ...FILE, name: 'next', absolutePath: '/next' }]
    renderFileView()

    await userEvent.click(screen.getByText('docs'))
    await userEvent.keyboard('{ArrowDown}')

    expect(cellByName('next')?.getAttribute('aria-selected')).toBe('true')
  })

  it('达到上限时显示截断提示', () => {
    mockDirectory.files = [
      { ...FILE, name: 'f0', absolutePath: '/f0' },
      { ...FILE, name: 'f1', absolutePath: '/f1' },
    ]

    renderFileView()

    expect(screen.getByText('fileExplorerList.truncated')).not.toBeNull()
  })

  it('错误且无数据时显示重试', async () => {
    mockDirectory.files = []
    mockDirectory.error = new Error('boom')

    renderFileView()

    await userEvent.click(screen.getByText('fileExplorerList.retry'))
    expect(mockDirectory.refetch).toHaveBeenCalled()
  })

  it('Ctrl+C / Ctrl+X 把选中项写入剪贴板', async () => {
    renderFileView()
    await userEvent.click(screen.getByText('docs'))

    await userEvent.keyboard('{Control>}c{/Control}')
    expect(mockCopyMove.handleCopy).toHaveBeenCalledWith([FILE])

    await userEvent.keyboard('{Control>}x{/Control}')
    expect(mockCopyMove.handleCut).toHaveBeenCalledWith([FILE])
  })

  it('Ctrl+V 在剪贴板可用时粘贴到当前目录', async () => {
    mockCopyMove.canPaste = true
    renderFileView()
    await userEvent.click(screen.getByText('docs'))

    await userEvent.keyboard('{Control>}v{/Control}')

    expect(mockCopyMove.handlePaste).toHaveBeenCalledWith('/')
  })

  it('Ctrl+V 在剪贴板不可用时不触发粘贴', async () => {
    renderFileView()
    await userEvent.click(screen.getByText('docs'))

    await userEvent.keyboard('{Control>}v{/Control}')

    expect(mockCopyMove.handlePaste).not.toHaveBeenCalled()
  })

  it('按设置过滤数据层标记为隐藏的条目', () => {
    mockDirectory.files = [
      { ...FILE, name: 'a.txt', type: 'file', absolutePath: '/a.txt', isHidden: false },
      { ...FILE, name: '.env', type: 'file', absolutePath: '/.env', isHidden: true },
    ]

    const { rerender } = renderFileView()

    expect(screen.getByText('a.txt')).not.toBeNull()
    expect(screen.queryByText('.env')).toBeNull()

    mockUi.showHiddenFiles = true
    rerender(viewElement())

    expect(screen.getByText('.env')).not.toBeNull()
  })

  it('底部状态栏随选择状态切换文案', async () => {
    mockDirectory.files = [
      { ...FILE, name: 'a.txt', type: 'file', absolutePath: '/a.txt' },
      { ...FILE, name: 'b.txt', type: 'file', absolutePath: '/b.txt' },
    ]

    renderFileView()

    const counter = screen.getByTestId('file-explorer-count')
    expect(counter.textContent).toBe('fileExplorerList.totalCount')

    await userEvent.click(screen.getByText('a.txt'))
    expect(counter.textContent).toBe('fileExplorerList.selectedCount')
  })

  it('过滤只保留名称匹配的条目', () => {
    mockDirectory.files = [
      { ...FILE, name: 'docs', absolutePath: '/docs' },
      { ...FILE, name: 'photos', type: 'file', absolutePath: '/photos' },
    ]

    renderFileView({ filterQuery: 'pho' })

    expect(cellByName('photos')).not.toBeNull()
    expect(screen.queryByText('docs')).toBeNull()
  })

  it('过滤无匹配时区分「没有匹配项」与「空目录」', () => {
    renderFileView({ filterQuery: 'zzz' })

    expect(screen.getByText('fileExplorerList.noMatches')).not.toBeNull()
    expect(screen.queryByText('fileExplorerList.empty')).toBeNull()
  })

  it('过滤时状态栏显示匹配数', () => {
    mockDirectory.files = [
      { ...FILE, name: 'docs', absolutePath: '/docs' },
      { ...FILE, name: 'photos', type: 'file', absolutePath: '/photos' },
    ]

    renderFileView({ filterQuery: 'pho' })

    expect(screen.getByTestId('file-explorer-count').textContent).toBe(
      'fileExplorerList.filteredCount',
    )
  })

  it('详细信息布局按粗分类显示类型列，未知文件归入 other', () => {
    vi.mocked(imageApi.getThumbnail).mockReturnValue(
      new Promise<Uint8Array | null>(() => undefined),
    )
    mockDirectory.files = [
      FILE,
      { ...FILE, name: 'photo.png', type: 'file', absolutePath: '/photo.png' },
      { ...FILE, name: 'mystery.unknownext', type: 'file', absolutePath: '/mystery.unknownext' },
    ]
    renderFileView()

    expect(cellByName('docs')?.textContent).toContain('fileKind.directory')
    expect(cellByName('photo.png')?.textContent).toContain('fileKind.image')
    expect(cellByName('mystery.unknownext')?.textContent).toContain('fileKind.other')
  })

  it('类型筛选只保留对应类型并可与名称过滤叠加', () => {
    mockDirectory.files = [
      { ...FILE, name: 'photo.png', type: 'file', absolutePath: '/photo.png' },
      { ...FILE, name: 'logo.png', type: 'file', absolutePath: '/logo.png' },
      { ...FILE, name: 'notes.txt', type: 'file', absolutePath: '/notes.txt' },
      FILE,
    ]
    const { rerender } = renderFileView({ filterKind: 'image' })

    expect(screen.getByText('photo.png')).not.toBeNull()
    expect(screen.getByText('logo.png')).not.toBeNull()
    expect(screen.queryByText('notes.txt')).toBeNull()
    expect(screen.queryByText('docs')).toBeNull()
    expect(screen.getByTestId('file-explorer-count').textContent).toBe(
      'fileExplorerList.filteredCount',
    )

    rerender(viewElement({ filterKind: 'image', filterQuery: 'logo' }))
    expect(screen.queryByText('photo.png')).toBeNull()
    expect(cellByName('logo.png')).not.toBeNull()

    rerender(viewElement({ filterKind: 'directory' }))
    expect(screen.getByText('docs')).not.toBeNull()
    expect(screen.queryByText('photo.png')).toBeNull()
  })

  it('类型筛选无匹配时显示「没有匹配项」', () => {
    mockDirectory.files = [{ ...FILE, name: 'notes.txt', type: 'file', absolutePath: '/notes.txt' }]
    renderFileView({ filterKind: 'image' })

    expect(screen.getByText('fileExplorerList.noMatches')).not.toBeNull()
    expect(screen.queryByText('fileExplorerList.empty')).toBeNull()
  })

  it('双击媒体文件用默认播放器播放当前列表中的媒体', () => {
    mockDirectory.files = [
      { ...FILE, name: 'a.mp4', type: 'file', absolutePath: '/a.mp4' },
      { ...FILE, name: 'b.mkv', type: 'file', absolutePath: '/b.mkv' },
      { ...FILE, name: 'note.txt', type: 'file', absolutePath: '/note.txt' },
    ]
    renderFileView()

    const cell = cellByName('a.mp4')
    if (!cell) throw new Error('missing media cell')
    fireEvent.doubleClick(cell)

    expect(mockMpvPlayback.play).toHaveBeenCalledWith(['/a.mp4', '/b.mkv'], '/a.mp4')
  })

  it('Enter 打开焦点目录', async () => {
    renderFileView()

    await userEvent.click(screen.getByText('docs'))
    await userEvent.keyboard('{Enter}')

    expect(mockUpdateCurrentPath).toHaveBeenCalledWith('s1', '/docs')
  })

  it('Backspace 返回上级目录', async () => {
    renderFileView({ currentPath: '/a/b' })

    await userEvent.click(screen.getByText('docs'))
    await userEvent.keyboard('{Backspace}')

    expect(mockUpdateCurrentPath).toHaveBeenCalledWith('s1', '/a')
  })

  it('Home / End 跳到首项与末项', async () => {
    mockDirectory.files = ['a', 'b', 'c'].map((name) => ({
      ...FILE,
      name,
      absolutePath: `/${name}`,
    }))
    renderFileView()

    await userEvent.click(screen.getByText('a'))
    await userEvent.keyboard('{End}')
    expect(cellByName('c')?.getAttribute('aria-selected')).toBe('true')

    await userEvent.keyboard('{Home}')
    expect(cellByName('a')?.getAttribute('aria-selected')).toBe('true')
  })

  it('Shift+方向键扩展选择区间', async () => {
    mockDirectory.files = ['a', 'b', 'c'].map((name) => ({
      ...FILE,
      name,
      absolutePath: `/${name}`,
    }))
    renderFileView()

    await userEvent.click(screen.getByText('a'))
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')

    expect(cellByName('a')?.getAttribute('aria-selected')).toBe('true')
    expect(cellByName('b')?.getAttribute('aria-selected')).toBe('true')
    expect(cellByName('c')?.getAttribute('aria-selected')).toBe('false')
  })

  it('已加书签的目录在名称旁显示书签标记', () => {
    useBookmarkStore.setState({ bookmarks: { c1: ['/docs'] } })
    renderFileView()

    expect(screen.getByTestId('bookmark-star')).not.toBeNull()
  })

  it('图标布局下书签标记跟随名称行', () => {
    setPreferences({ layout: FILE_VIEW_LAYOUT.ICONS })
    useBookmarkStore.setState({ bookmarks: { c1: ['/docs'] } })
    renderFileView()

    expect(screen.getByTestId('bookmark-star').parentElement?.textContent).toBe('docs')
  })

  it('Escape 清空选择', async () => {
    renderFileView()

    await userEvent.click(screen.getByText('docs'))
    expect(cellByName('docs')?.getAttribute('aria-selected')).toBe('true')

    await userEvent.keyboard('{Escape}')
    expect(cellByName('docs')?.getAttribute('aria-selected')).toBe('false')
  })

  it('详细信息布局图片文件先显示默认图标，缩略图就绪后替换', async () => {
    let resolveThumbnail: (value: Uint8Array | null) => void = () => undefined
    vi.mocked(imageApi.getThumbnail).mockReturnValue(
      new Promise<Uint8Array | null>((resolve) => {
        resolveThumbnail = resolve
      }),
    )
    mockDirectory.files = [{ ...FILE, name: 'photo.png', type: 'file', absolutePath: '/photo.png' }]
    renderFileView()

    const cell = cellByName('photo.png')
    expect(cell?.querySelector('svg')).not.toBeNull()
    expect(cell?.querySelector('img')).toBeNull()

    resolveThumbnail(new Uint8Array([1, 2, 3]))
    await waitFor(() => expect(cell?.querySelector('img')).not.toBeNull())

    const image = cell?.querySelector('img')
    expect(image?.getAttribute('src')).toBe('data:image/webp;base64,AQID')
  })

  it('图标布局图片文件在缩略图就绪后替换默认图标', async () => {
    setPreferences({ layout: FILE_VIEW_LAYOUT.ICONS })
    vi.mocked(imageApi.getThumbnail).mockResolvedValue(new Uint8Array([1, 2, 3]))
    mockDirectory.files = [{ ...FILE, name: 'photo.png', type: 'file', absolutePath: '/photo.png' }]
    renderFileView()

    await waitFor(() => expect(cellByName('photo.png')?.querySelector('img')).not.toBeNull())
  })

  it('按连接偏好切换布局与行密度', () => {
    mockDirectory.files = [
      { ...FILE, name: 'a.txt', type: 'file', absolutePath: '/a.txt' },
      { ...FILE, name: '.env', type: 'file', absolutePath: '/.env', isHidden: true },
    ]

    renderFileView()
    expect(screen.getByTestId('file-view').getAttribute('data-view-layout')).toBe('details')
    expect(screen.getByTestId('file-row').style.height).toBe('32px')

    act(() => {
      setPreferences({ rowDensity: ROW_DENSITY.COMPACT })
    })
    expect(screen.getByTestId('file-row').style.height).toBe('28px')

    act(() => {
      setPreferences({ layout: FILE_VIEW_LAYOUT.ICONS })
    })
    expect(screen.getByTestId('file-view').getAttribute('data-view-layout')).toBe('icons')
    expect(screen.queryByTestId('file-row')).toBeNull()
  })

  it('图标布局按图标大小档位渲染缩略图尺寸', async () => {
    setPreferences({ layout: FILE_VIEW_LAYOUT.ICONS, iconSize: ICON_SIZE.LARGE })
    vi.mocked(imageApi.getThumbnail).mockResolvedValue(new Uint8Array([1, 2, 3]))
    mockDirectory.files = [{ ...FILE, name: 'photo.png', type: 'file', absolutePath: '/photo.png' }]
    renderFileView()

    await waitFor(() => expect(cellByName('photo.png')?.querySelector('img')).not.toBeNull())
  })

  it('按连接偏好排序并在图标布局生效', () => {
    setPreferences({
      layout: FILE_VIEW_LAYOUT.ICONS,
      sortBy: SORT_FIELD.SIZE,
      sortOrder: SORT_ORDER.DESC,
      folderOrder: FOLDER_ORDER.MIXED,
    })
    mockDirectory.files = [
      { ...FILE, name: 'small.txt', type: 'file', size: 10, absolutePath: '/small.txt' },
      { ...FILE, name: 'big.txt', type: 'file', size: 300, absolutePath: '/big.txt' },
      { ...FILE, name: 'empty-dir', type: 'directory', size: 0, absolutePath: '/empty-dir' },
    ]

    renderFileView()

    const rendered = Array.from(document.querySelectorAll('[data-file-item]')).map((node) =>
      node.getAttribute('data-file-item'),
    )
    expect(rendered).toEqual(['big.txt', 'small.txt', 'empty-dir'])
  })

  it('分组显示按排序字段插入组标题并保持文件顺序', () => {
    setPreferences({
      groupBy: GROUP_BY.SORT,
      sortBy: SORT_FIELD.KIND,
      folderOrder: FOLDER_ORDER.MIXED,
    })
    mockDirectory.files = [
      { ...FILE, name: 'a.zip', type: 'file', absolutePath: '/a.zip' },
      { ...FILE, name: 'c.txt', type: 'file', absolutePath: '/c.txt' },
      { ...FILE, name: 'd.js', type: 'file', absolutePath: '/d.js' },
    ]

    renderFileView()

    expect(screen.getAllByRole('rowheader').map((header) => header.textContent)).toEqual([
      'fileKind.document1',
      'fileKind.code1',
      'fileKind.archive1',
    ])
    const rendered = Array.from(document.querySelectorAll('[data-file-item]')).map((node) =>
      node.getAttribute('data-file-item'),
    )
    expect(rendered).toEqual(['c.txt', 'd.js', 'a.zip'])
  })

  it('点击详细信息表头把排序写回连接偏好', () => {
    renderFileView()

    const nameHeader = screen
      .getAllByRole('button')
      .find((button) => button.textContent?.includes('fileExplorerList.name'))
    if (!nameHeader) throw new Error('Name header not found')
    fireEvent.click(nameHeader)

    expect(useFileViewPreferencesStore.getState().preferences.c1).toMatchObject({
      sortBy: SORT_FIELD.NAME,
      sortOrder: SORT_ORDER.DESC,
    })
  })

  it('分组依据与排序字段解耦', () => {
    setPreferences({
      groupBy: SORT_FIELD.KIND,
      sortBy: SORT_FIELD.SIZE,
      folderOrder: FOLDER_ORDER.MIXED,
    })
    mockDirectory.files = [
      { ...FILE, name: 'big.txt', type: 'file', size: 300, absolutePath: '/big.txt' },
      { ...FILE, name: 'small.png', type: 'file', size: 10, absolutePath: '/small.png' },
      { ...FILE, name: 'mid.zip', type: 'file', size: 100, absolutePath: '/mid.zip' },
    ]

    renderFileView()

    expect(screen.getAllByRole('rowheader').map((header) => header.textContent)).toEqual([
      'fileKind.image1',
      'fileKind.archive1',
      'fileKind.document1',
    ])
    const rendered = Array.from(document.querySelectorAll('[data-file-item]')).map((node) =>
      node.getAttribute('data-file-item'),
    )
    expect(rendered).toEqual(['small.png', 'mid.zip', 'big.txt'])
  })

  it('点击分组标题折叠/展开分组，折叠组不显示且不计入选择', async () => {
    setPreferences({ groupBy: SORT_FIELD.KIND, folderOrder: FOLDER_ORDER.MIXED })
    mockDirectory.files = [
      { ...FILE, name: 'a.txt', type: 'file', absolutePath: '/a.txt' },
      { ...FILE, name: 'b.js', type: 'file', absolutePath: '/b.js' },
      { ...FILE, name: 'c.zip', type: 'file', absolutePath: '/c.zip' },
    ]

    renderFileView()
    await userEvent.click(cellByName('a.txt') ?? screen.getByRole('grid'))
    expect(cellByName('a.txt')?.getAttribute('aria-selected')).toBe('true')

    const toggles = screen.getAllByTestId('group-toggle')
    expect(toggles).toHaveLength(3)
    expect(toggles[0]?.getAttribute('aria-expanded')).toBe('true')

    await userEvent.click(toggles[0] ?? screen.getByRole('grid'))
    expect(cellByName('a.txt')).toBeNull()
    expect(cellByName('b.js')).not.toBeNull()
    expect(screen.getAllByTestId('group-toggle')[0]?.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getAllByRole('rowheader')[0]?.textContent).toBe('fileKind.document1')
    expect(screen.getByTestId('file-explorer-count').textContent).toBe(
      'fileExplorerList.totalCount',
    )

    await userEvent.click(screen.getAllByTestId('group-toggle')[1] ?? screen.getByRole('grid'))
    await userEvent.click(screen.getAllByTestId('group-toggle')[2] ?? screen.getByRole('grid'))
    expect(document.querySelectorAll('[data-file-item]').length).toBe(0)
    expect(screen.getAllByRole('rowheader')).toHaveLength(3)
    expect(screen.queryByTestId('empty-new-folder')).toBeNull()

    await userEvent.click(screen.getAllByTestId('group-toggle')[0] ?? screen.getByRole('grid'))
    expect(cellByName('a.txt')).not.toBeNull()
    expect(cellByName('a.txt')?.getAttribute('aria-selected')).toBe('false')
  })

  it('缩略图失败后保持默认图标，重新挂载时重试', async () => {
    const file: FileInfo = {
      ...FILE,
      name: 'broken.png',
      type: 'file',
      absolutePath: '/broken.png',
    }
    mockDirectory.files = [file]
    vi.mocked(imageApi.getThumbnail).mockRejectedValueOnce(new Error('offline'))
    const service = getSharedThumbnailService()
    const key = thumbnailKeyOf('s1', file)

    const view = renderFileView()
    await waitFor(() => expect(service.getSnapshot(key)).toEqual({ status: 'failed' }))
    expect(cellByName('broken.png')?.querySelector('img')).toBeNull()
    expect(cellByName('broken.png')?.querySelector('svg')).not.toBeNull()

    vi.mocked(imageApi.getThumbnail).mockResolvedValue(new Uint8Array([1, 2, 3]))
    view.unmount()
    renderFileView()
    await waitFor(() => expect(cellByName('broken.png')?.querySelector('img')).not.toBeNull())
    expect(imageApi.getThumbnail).toHaveBeenCalledTimes(2)
    expect(cellByName('broken.png')?.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/webp;base64,AQID',
    )
  })

  it('不支持解码的图片格式保持默认图标且不请求缩略图', async () => {
    mockDirectory.files = [{ ...FILE, name: 'raw.heic', type: 'file', absolutePath: '/raw.heic' }]
    renderFileView()

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(imageApi.getThumbnail).not.toHaveBeenCalled()
    expect(cellByName('raw.heic')?.querySelector('img')).toBeNull()
    expect(cellByName('raw.heic')?.querySelector('svg')).not.toBeNull()
  })

  it('Ctrl+方向只移动光标，Ctrl+Space 切换焦点项选中', async () => {
    mockDirectory.files = ['a', 'b', 'c'].map((name) => ({
      ...FILE,
      name,
      absolutePath: `/${name}`,
    }))
    renderFileView()
    await userEvent.click(screen.getByText('a'))

    fireEvent.keyDown(cellByName('a') ?? document.body, { key: 'ArrowDown', ctrlKey: true })
    await waitFor(() => expect(document.activeElement).toBe(cellByName('b')))
    expect(cellByName('a')?.getAttribute('aria-selected')).toBe('true')
    expect(cellByName('b')?.getAttribute('aria-selected')).toBe('false')

    fireEvent.keyDown(cellByName('b') ?? document.body, { key: ' ', code: 'Space', ctrlKey: true })
    await waitFor(() => expect(cellByName('b')?.getAttribute('aria-selected')).toBe('true'))
  })

  it('键入跳转按前缀匹配并在组合结束后跳转', async () => {
    mockDirectory.files = ['alpha', 'beta', 'gamma'].map((name) => ({
      ...FILE,
      name,
      absolutePath: `/${name}`,
    }))
    const first = renderFileView()
    await userEvent.click(screen.getByText('alpha'))

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'b' })
    await waitFor(() => expect(cellByName('beta')?.getAttribute('aria-selected')).toBe('true'))
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'e' })
    await waitFor(() => expect(screen.getByTestId('type-ahead-hint').textContent).toBe('be'))

    first.unmount()
    renderFileView()
    await userEvent.click(screen.getByText('alpha'))
    const view = screen.getByTestId('file-view')
    const container = view.querySelector<HTMLElement>('[tabindex="0"]')
    if (!container) throw new Error('missing list container')
    fireEvent.compositionStart(container)
    fireEvent.compositionUpdate(container, { data: 'ga' })
    fireEvent.compositionEnd(container, { data: 'ga' })
    await waitFor(() => expect(cellByName('gamma')?.getAttribute('aria-selected')).toBe('true'))
  })

  it('Esc 在过滤激活时先清除过滤而不是清空选择', async () => {
    const onClearFilter = vi.fn()
    mockDirectory.files = [
      { ...FILE, name: 'photos', type: 'file', absolutePath: '/photos' },
      { ...FILE, name: 'docs', absolutePath: '/docs' },
    ]
    renderFileView({ filterQuery: 'pho', onClearFilter })
    await userEvent.click(cellByName('photos') ?? screen.getByRole('grid'))

    fireEvent.keyDown(cellByName('photos') ?? document.body, { key: 'Escape' })
    expect(onClearFilter).toHaveBeenCalledTimes(1)
    expect(cellByName('photos')?.getAttribute('aria-selected')).toBe('true')
  })

  it('过滤变化裁掉不可见选择但保留仍可见的选择', async () => {
    mockDirectory.files = [
      { ...FILE, name: 'a.txt', type: 'file', absolutePath: '/a.txt' },
      { ...FILE, name: 'b.txt', type: 'file', absolutePath: '/b.txt' },
    ]
    const { rerender } = renderFileView()
    await userEvent.click(screen.getByText('a.txt'))

    rerender(viewElement({ filterQuery: 'a' }))
    expect(cellByName('a.txt')?.getAttribute('aria-selected')).toBe('true')

    rerender(viewElement({ filterQuery: 'b' }))
    expect(cellByName('a.txt')).toBeNull()
    expect(screen.getByTestId('file-explorer-count').textContent).toBe(
      'fileExplorerList.filteredCount',
    )
  })

  it('过滤命中片段用 mark 高亮', () => {
    mockDirectory.files = [
      { ...FILE, name: 'photos', type: 'file', absolutePath: '/photos' },
      { ...FILE, name: 'docs', absolutePath: '/docs' },
    ]
    renderFileView({ filterQuery: 'pho' })

    expect(cellByName('photos')?.querySelector('mark')?.textContent).toBe('pho')
  })

  it('有数据且刷新失败时保留列表并显示非阻塞错误与重试', async () => {
    mockDirectory.error = new Error('offline')
    renderFileView()

    expect(screen.getByTestId('file-list-error')).not.toBeNull()
    expect(screen.getByText('docs')).not.toBeNull()
    await userEvent.click(screen.getByTestId('file-list-error-retry'))
    expect(mockDirectory.refetch).toHaveBeenCalled()
  })

  it('过滤无匹配时可直接清除过滤，空目录时可新建文件夹', async () => {
    const onClearFilter = vi.fn()
    const onRequestNewFolder = vi.fn()
    const { rerender } = renderFileView({ filterQuery: 'zzz', onClearFilter })
    await userEvent.click(screen.getByTestId('empty-clear-filter'))
    expect(onClearFilter).toHaveBeenCalledTimes(1)

    mockDirectory.files = []
    rerender(viewElement({ onRequestNewFolder }))
    await userEvent.click(screen.getByTestId('empty-new-folder'))
    expect(onRequestNewFolder).toHaveBeenCalledTimes(1)
  })
})
