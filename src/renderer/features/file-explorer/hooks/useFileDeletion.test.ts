import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { useFileDeletion } from './use-file-deletion.js'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string | ((ns: unknown) => unknown)) => {
      if (typeof key === 'function') {
        const path: string[] = []
        const proxy = new Proxy(
          {},
          {
            get(_target, prop) {
              if (typeof prop === 'string') path.push(prop)
              return proxy
            },
          },
        )
        key(proxy)
        return path.join('.')
      }
      return key
    },
  }),
}))

const mockInvalidateSession = vi.fn().mockResolvedValue(undefined)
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

const mockDelete = vi.fn()
const mockDeleteFast = vi.fn()

const mockFile1: FileInfo = {
  name: 'file1.txt',
  type: 'file',
  size: 100,
  modifyTime: 1000,
  absolutePath: '/home/file1.txt',
  isHidden: false,
}

const mockFile2: FileInfo = {
  name: 'file2.txt',
  type: 'file',
  size: 200,
  modifyTime: 2000,
  absolutePath: '/home/file2.txt',
  isHidden: false,
}

describe('useFileDeletion', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      electronAPI: {
        protocol: { delete: mockDelete, deleteFast: mockDeleteFast },
      },
    })
    mockDelete.mockReset()
    mockDeleteFast.mockReset()
    mockInvalidateSession.mockReset().mockResolvedValue(undefined)
    mockAddToast.mockReset()
  })

  it('should return early when files array is empty', async () => {
    const { result } = renderHook(() => useFileDeletion('session-1'))
    let deleted: unknown
    await act(async () => {
      deleted = await result.current.handleDelete([])
    })

    expect(deleted).toBe(false)
    expect(mockDelete).not.toHaveBeenCalled()
    expect(mockAddToast).not.toHaveBeenCalled()
    expect(mockInvalidateSession).not.toHaveBeenCalled()
  })

  it('should call delete for each file and show success toast when all succeed', async () => {
    mockDelete.mockResolvedValue({
      requestId: '1',
      success: true,
      value: undefined,
      error: undefined,
    })

    const { result } = renderHook(() => useFileDeletion('session-1'))
    let deleted: unknown
    await act(async () => {
      deleted = await result.current.handleDelete([mockFile1, mockFile2])
    })

    expect(deleted).toBe(true)
    expect(mockDelete).toHaveBeenCalledWith('session-1', mockFile1)
    expect(mockDelete).toHaveBeenCalledWith('session-1', mockFile2)
    expect(mockDelete).toHaveBeenCalledTimes(2)
    expect(mockAddToast).toHaveBeenCalledWith({ type: 'success', message: 'toast.deleteSuccess' })
    expect(mockInvalidateSession).toHaveBeenCalledWith('session-1')
  })

  it('should stop on first failure and show error toast', async () => {
    const errorObj = { code: 'EPERM', message: 'Permission denied' }
    mockDelete
      .mockResolvedValueOnce({ requestId: '1', success: true, value: undefined, error: undefined })
      .mockResolvedValueOnce({
        requestId: '2',
        success: false,
        value: undefined,
        error: errorObj,
      })

    const { result } = renderHook(() => useFileDeletion('session-1'))
    let deleted: unknown
    await act(async () => {
      deleted = await result.current.handleDelete([mockFile1, mockFile2])
    })

    expect(deleted).toBe(false)
    expect(mockDelete).toHaveBeenCalledTimes(2)
    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'error',
      message: 'toast.deleteFailed: errors.UNKNOWN',
    })
    expect(mockInvalidateSession).not.toHaveBeenCalled()
  })

  it('should show Unknown error when formatErrorMessage returns empty', async () => {
    mockDelete.mockResolvedValue({
      requestId: '1',
      success: false,
      value: undefined,
      error: '',
    })

    const { result } = renderHook(() => useFileDeletion('session-1'))
    let deleted: unknown
    await act(async () => {
      deleted = await result.current.handleDelete([mockFile1])
    })

    expect(deleted).toBe(false)
    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'error',
      message: 'toast.deleteFailed: errors.UNKNOWN',
    })
  })

  it('should call deleteFast and show success toast', async () => {
    mockDeleteFast.mockResolvedValue({
      requestId: '1',
      success: true,
      value: undefined,
      error: undefined,
    })

    const { result } = renderHook(() => useFileDeletion('session-1'))
    let deleted: unknown
    await act(async () => {
      deleted = await result.current.handleFastDelete(mockFile1)
    })

    expect(deleted).toBe(true)
    expect(mockDeleteFast).toHaveBeenCalledWith('session-1', mockFile1)
    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'success',
      message: 'toast.fastDeleteSuccess',
    })
    expect(mockInvalidateSession).toHaveBeenCalledWith('session-1')
  })

  it('should show error toast when deleteFast fails', async () => {
    mockDeleteFast.mockResolvedValue({
      requestId: '1',
      success: false,
      value: undefined,
      error: { code: 'NOT_SUPPORTED', message: 'no exec' },
    })

    const { result } = renderHook(() => useFileDeletion('session-1'))
    let deleted: unknown
    await act(async () => {
      deleted = await result.current.handleFastDelete(mockFile1)
    })

    expect(deleted).toBe(false)
    expect(mockAddToast).toHaveBeenCalledWith({
      type: 'error',
      message: 'toast.fastDeleteFailed: errors.NOT_SUPPORTED',
    })
    expect(mockInvalidateSession).not.toHaveBeenCalled()
  })

  it('should handle single file deletion successfully', async () => {
    mockDelete.mockResolvedValue({
      requestId: '1',
      success: true,
      value: undefined,
      error: undefined,
    })

    const { result } = renderHook(() => useFileDeletion('session-1'))
    let deleted: unknown
    await act(async () => {
      deleted = await result.current.handleDelete([mockFile1])
    })

    expect(deleted).toBe(true)
    expect(mockDelete).toHaveBeenCalledWith('session-1', mockFile1)
    expect(mockAddToast).toHaveBeenCalledWith({ type: 'success', message: 'toast.deleteSuccess' })
    expect(mockInvalidateSession).toHaveBeenCalledWith('session-1')
  })
})
