import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import type { ConflictResolution } from '../components/ConflictDialog.js'
import { useFileClipboardStore } from '../stores/clipboard.js'
import { useFileCopyMove } from './use-file-copy-move.js'

const mockInvalidateSession = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
const mockSetOperating = vi.fn()
const mockAddToast = vi.fn()

vi.mock('./use-directory-invalidation.js', () => ({
  useDirectoryInvalidation: () => ({
    invalidateSession: mockInvalidateSession,
    invalidatePath: vi.fn(),
  }),
}))

vi.mock('../../session/stores/session.js', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      setOperating: mockSetOperating,
      sessions: [],
    }),
}))

vi.mock('../../../stores/index.js', () => ({
  useUiStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ addToast: mockAddToast }),
}))

vi.mock('../../../utils/index.js', () => ({
  logger: { info: vi.fn(), catch: vi.fn() },
}))

const mockProtocolList = vi.fn()
const mockProtocolCopy = vi.fn()
const mockProtocolCopyFast = vi.fn()
const mockProtocolMove = vi.fn()

const createMockFile = (
  name: string,
  type: 'file' | 'directory' = 'file',
  path?: string,
): FileInfo => ({
  name,
  type,
  size: 100,
  modifyTime: Date.now(),
  permissions: 'rw-r--r--',
  owner: 'user',
  absolutePath: path ?? `/${name}`,
  isHidden: false,
})

const successListResponse = (files: FileInfo[] = []) => ({
  requestId: 'test',
  success: true as const,
  value: files,
  error: undefined,
})

const successVoidResponse = {
  requestId: 'test',
  success: true as const,
  value: [],
  error: undefined,
}

const errorResponse = (code = 'ERR', message = 'fail') => ({
  requestId: 'test',
  success: false as const,
  value: undefined,
  error: { code, message },
})

describe('useFileCopyMove', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockInvalidateSession.mockResolvedValue(undefined)
    mockAddToast.mockReset()
    mockProtocolList.mockReset()
    mockProtocolCopy.mockReset()
    mockProtocolCopyFast.mockReset()
    mockProtocolMove.mockReset()
    useFileClipboardStore.setState({ sessionId: null, mode: null, files: [] })
    vi.stubGlobal('window', {
      electronAPI: {
        protocol: {
          list: mockProtocolList,
          copy: mockProtocolCopy,
          copyFast: mockProtocolCopyFast,
          move: mockProtocolMove,
        },
      },
    })
  })

  // 1. handleCopy
  it('handleCopy: sets pendingFiles + pendingOperation=copy + targetFolderDialogOpen=true', () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const files = [createMockFile('a.txt')]

    act(() => {
      result.current.handleCopyTo(files)
    })

    expect(result.current.pendingFiles).toEqual(files)
    expect(result.current.pendingOperation).toBe('copy')
    expect(result.current.targetFolderDialogOpen).toBe(true)
  })

  // 2. handleMove
  it('handleMove: sets pendingFiles + pendingOperation=move + targetFolderDialogOpen=true', () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const files = [createMockFile('a.txt')]

    act(() => {
      result.current.handleMoveTo(files)
    })

    expect(result.current.pendingFiles).toEqual(files)
    expect(result.current.pendingOperation).toBe('move')
    expect(result.current.targetFolderDialogOpen).toBe(true)
  })

  // 3. handleSelectTargetFolder: no pendingOperation returns INVALID_STATE error
  it('handleSelectTargetFolder: no pendingOperation returns INVALID_STATE error', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const targetDir = createMockFile('target', 'directory', '/target')

    let res: unknown
    await act(async () => {
      res = await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(res).toEqual({
      success: false,
      value: null,
      error: { code: 'INVALID_STATE', message: 'error.noOperationPending' },
    })
  })

  // 4. handleSelectTargetFolder: directory moved to self subpath returns SELF_CONTAINED error
  it('handleSelectTargetFolder: directory moved to self subpath returns SELF_CONTAINED error', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const dir = createMockFile('mydir', 'directory', '/home/mydir')
    const targetDir = createMockFile('mydir', 'directory', '/home/mydir/sub')

    act(() => {
      result.current.handleMoveTo([dir])
    })

    let res: unknown
    await act(async () => {
      res = await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(res).toEqual({
      success: false,
      value: null,
      error: { code: 'SELF_CONTAINED', message: 'toast.cannotMoveToSelf' },
    })
  })

  // 5. handleSelectTargetFolder: list failure returns LIST_FAILED error
  it('handleSelectTargetFolder: list failure returns LIST_FAILED error', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const files = [createMockFile('a.txt')]
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(errorResponse('LIST_ERR', 'cannot list'))

    let res: unknown
    await act(async () => {
      res = await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(res).toEqual({
      success: false,
      value: null,
      error: { code: 'LIST_FAILED', message: 'cannot list' },
    })
  })

  // 6. handleSelectTargetFolder: conflicts found opens conflictDialog
  it('handleSelectTargetFolder: conflicts found opens conflictDialog', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target')
    const targetFile = createMockFile('a.txt', 'file', '/target/a.txt')

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([targetFile]))

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(result.current.conflictDialogOpen).toBe(true)
    expect(result.current.targetFolderDialogOpen).toBe(false)
    expect(result.current.conflicts).toHaveLength(1)
    expect(result.current.conflicts[0]?.sourceFile).toEqual(sourceFile)
    expect(result.current.conflicts[0]?.targetFile).toEqual(targetFile)
    expect(result.current.pendingTargetDir).toEqual(targetDir)
  })

  // 7. handleSelectTargetFolder: no conflicts executes operation directly
  it('handleSelectTargetFolder: no conflicts executes operation directly', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    let res: unknown
    await act(async () => {
      res = await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(res).toEqual({ success: true, value: undefined, error: null })
    expect(mockProtocolCopy).toHaveBeenCalledWith('test-session', [
      { file: sourceFile, targetPath: '/target/a.txt' },
    ])
  })

  // 7b. handleSelectTargetFolder: targetDir is ROOT_PATH produces /fileName
  it('handleSelectTargetFolder: targetDir is ROOT_PATH produces /fileName', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('root', 'directory', '/')

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(mockProtocolCopy).toHaveBeenCalledWith('test-session', [
      { file: sourceFile, targetPath: '/a.txt' },
    ])
  })

  // 7c. handleSelectTargetFolder: targetDir with trailing slash produces normalized path
  it('handleSelectTargetFolder: targetDir with trailing slash produces normalized path', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target/')

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(mockProtocolCopy).toHaveBeenCalledWith('test-session', [
      { file: sourceFile, targetPath: '/target/a.txt' },
    ])
  })

  // 8. handleSelectTargetFolder: copy success shows success toast
  it('handleSelectTargetFolder: copy success shows success toast', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'success',
      message: 'toast.copySuccess',
    })
  })

  // 9. handleSelectTargetFolder: 快速复制走 copyFast 而不是流式 copy
  it('handleSelectTargetFolder: 快速复制走 copyFast 并提示快速复制成功', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleFastCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolCopyFast.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(mockProtocolCopyFast).toHaveBeenCalledWith('test-session', [
      { file: sourceFile, targetPath: '/target/a.txt' },
    ])
    expect(mockProtocolCopy).not.toHaveBeenCalled()
    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'success',
      message: 'toast.fastCopySuccess',
    })
  })

  // 10. handleSelectTargetFolder: move success shows success toast
  it('handleSelectTargetFolder: move success shows success toast', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleMoveTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolMove.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'success',
      message: 'toast.moveSuccess',
    })
  })

  // 10. handleSelectTargetFolder: copy failure shows error toast
  it('handleSelectTargetFolder: copy failure shows error toast', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolCopy.mockResolvedValue(errorResponse('COPY_ERR', 'copy failed'))

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'error',
      message: 'toast.failureWithName',
    })
  })

  // 11. handleSelectTargetFolder: move failure shows error toast
  it('handleSelectTargetFolder: move failure shows error toast', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const files = [sourceFile]
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleMoveTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolMove.mockResolvedValue(errorResponse('MOVE_ERR', 'move failed'))

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'error',
      message: 'toast.failureWithName',
    })
  })

  // 12. handleConflictResolution: skip strategy skips files
  it('handleConflictResolution: skip strategy skips files', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const targetFile = createMockFile('a.txt', 'file', '/target/a.txt')
    const targetDir = createMockFile('target', 'directory', '/target')
    const files = [sourceFile]

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([targetFile]))

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    expect(result.current.conflictDialogOpen).toBe(true)

    const resolutions: ConflictResolution[] = [{ sourceFile, targetFile, strategy: 'skip' }]

    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleConflictResolution(resolutions)
    })

    // skip means no copy call
    expect(mockProtocolCopy).not.toHaveBeenCalled()
    // still shows success toast since no items to process
    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'success',
      message: 'toast.copySuccess',
    })
  })

  // 13. handleConflictResolution: keepBoth strategy generates unique filename
  it('handleConflictResolution: keepBoth strategy generates unique filename', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const targetFile = createMockFile('a.txt', 'file', '/target/a.txt')
    const targetDir = createMockFile('target', 'directory', '/target')
    const files = [sourceFile]

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([targetFile]))

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    const resolutions: ConflictResolution[] = [{ sourceFile, targetFile, strategy: 'keepBoth' }]

    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleConflictResolution(resolutions)
    })

    expect(mockProtocolCopy).toHaveBeenCalledTimes(1)
    const callArgs = mockProtocolCopy.mock.calls[0]
    if (callArgs) {
      const items = callArgs[1] as Array<{ targetPath: string }>
      const targetPath = items[0]?.targetPath
      // Should be /target/a_<timestamp>.txt pattern
      expect(targetPath).toMatch(/^\/target\/a_\d{8}_\d{6}_\d{3}\.txt$/)
    }
  })

  // 14. handleConflictResolution: no pending data cleans state
  it('handleConflictResolution: no pending data cleans state', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))

    // Call handleConflictResolution with no pending state
    await act(async () => {
      await result.current.handleConflictResolution([])
    })

    expect(result.current.conflictDialogOpen).toBe(false)
    expect(result.current.pendingOperation).toBeNull()
    expect(result.current.pendingFiles).toEqual([])
    expect(result.current.pendingTargetDir).toBeNull()
    expect(result.current.conflicts).toEqual([])
  })

  // 15. handleConflictResolution: execution cleans all pending state
  it('handleConflictResolution: execution cleans all pending state', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const targetFile = createMockFile('a.txt', 'file', '/target/a.txt')
    const targetDir = createMockFile('target', 'directory', '/target')
    const files = [sourceFile]

    act(() => {
      result.current.handleCopyTo(files)
    })

    mockProtocolList.mockResolvedValue(successListResponse([targetFile]))

    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })

    const resolutions: ConflictResolution[] = [{ sourceFile, targetFile, strategy: 'keepBoth' }]

    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handleConflictResolution(resolutions)
    })

    expect(result.current.conflictDialogOpen).toBe(false)
    expect(result.current.pendingOperation).toBeNull()
    expect(result.current.pendingFiles).toEqual([])
    expect(result.current.pendingTargetDir).toBeNull()
    expect(result.current.conflicts).toEqual([])
  })

  // 16. 剪切写入剪贴板后可在同一连接粘贴
  it('handleCut: 写入剪贴板并把条目标记为剪切中', () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const files = [createMockFile('a.txt', 'file', '/src/a.txt')]

    act(() => {
      result.current.handleCut(files)
    })

    expect(useFileClipboardStore.getState().mode).toBe('cut')
    expect(result.current.canPaste).toBe(true)
    expect(result.current.cutPaths.has('/src/a.txt')).toBe(true)
  })

  // 17. 其他连接的剪贴板不生效
  it('canPaste: 其他连接的剪贴板不生效', () => {
    useFileClipboardStore
      .getState()
      .setClipboard('other-session', 'copy', [createMockFile('a.txt')])

    const { result } = renderHook(() => useFileCopyMove('test-session'))

    expect(result.current.canPaste).toBe(false)
    expect(result.current.cutPaths.size).toBe(0)
  })

  // 18. 复制粘贴到当前目录
  it('handlePaste: 复制粘贴到目标目录', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')

    act(() => {
      result.current.handleCopy([sourceFile])
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolCopy.mockResolvedValue(successVoidResponse)

    let res: unknown
    await act(async () => {
      res = await result.current.handlePaste('/target')
    })

    expect(res).toEqual({ success: true, value: undefined, error: null })
    expect(mockProtocolCopy).toHaveBeenCalledWith('test-session', [
      { file: sourceFile, targetPath: '/target/a.txt' },
    ])
    expect(useFileClipboardStore.getState().mode).toBe('copy')
  })

  // 19. 取消快速复制后再普通粘贴，冲突确认仍走普通复制
  it('取消快速复制后普通粘贴遇冲突仍走普通复制', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const targetFile = createMockFile('a.txt', 'file', '/target/a.txt')
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleFastCopyTo([sourceFile])
    })
    act(() => {
      result.current.closeTargetFolderDialog()
    })

    act(() => {
      result.current.handleCopy([sourceFile])
    })

    mockProtocolList.mockResolvedValue(successListResponse([targetFile]))
    await act(async () => {
      await result.current.handlePaste(targetDir.absolutePath)
    })
    expect(result.current.conflictDialogOpen).toBe(true)

    mockProtocolCopy.mockResolvedValue(successVoidResponse)
    await act(async () => {
      await result.current.handleConflictResolution([
        { sourceFile, targetFile, strategy: 'keepBoth' },
      ])
    })

    expect(mockProtocolCopy).toHaveBeenCalledTimes(1)
    expect(mockProtocolCopyFast).not.toHaveBeenCalled()
  })

  it('closeConflictDialog 清理待处理状态', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')
    const targetFile = createMockFile('a.txt', 'file', '/target/a.txt')
    const targetDir = createMockFile('target', 'directory', '/target')

    act(() => {
      result.current.handleFastCopyTo([sourceFile])
    })
    mockProtocolList.mockResolvedValue(successListResponse([targetFile]))
    await act(async () => {
      await result.current.handleSelectTargetFolder(targetDir)
    })
    expect(result.current.conflictDialogOpen).toBe(true)

    act(() => {
      result.current.closeConflictDialog()
    })

    expect(result.current.conflictDialogOpen).toBe(false)
    expect(result.current.pendingOperation).toBeNull()
    expect(result.current.pendingFiles).toEqual([])
    expect(result.current.pendingTargetDir).toBeNull()
    expect(result.current.conflicts).toEqual([])
  })

  it('handlePaste: 剪切粘贴成功后清空剪贴板', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))
    const sourceFile = createMockFile('a.txt', 'file', '/src/a.txt')

    act(() => {
      result.current.handleCut([sourceFile])
    })

    mockProtocolList.mockResolvedValue(successListResponse([]))
    mockProtocolMove.mockResolvedValue(successVoidResponse)

    await act(async () => {
      await result.current.handlePaste('/target')
    })

    expect(mockProtocolMove).toHaveBeenCalledWith('test-session', [
      { file: sourceFile, targetPath: '/target/a.txt' },
    ])
    await vi.waitFor(() => expect(useFileClipboardStore.getState().mode).toBeNull())
  })

  // 20. 剪贴板为空时粘贴返回错误
  it('handlePaste: 剪贴板为空返回 INVALID_STATE', async () => {
    const { result } = renderHook(() => useFileCopyMove('test-session'))

    let res: unknown
    await act(async () => {
      res = await result.current.handlePaste('/target')
    })

    expect(res).toEqual({
      success: false,
      value: null,
      error: { code: 'INVALID_STATE', message: 'error.noOperationPending' },
    })
  })
})
