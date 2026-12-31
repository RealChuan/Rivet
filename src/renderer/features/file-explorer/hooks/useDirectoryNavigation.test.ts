import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { useDirectoryNavigation } from './use-directory-navigation.js'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./use-directory-navigation-command.js', async (importOriginal) => {
  const actual = await importOriginal<{
    parentDirectoryOf: (currentPath: string) => string | null
  }>()
  return {
    ...actual,
    useDirectoryNavigationCommand: () => ({
      navigate: mocks.navigate,
      goParent: vi.fn(),
      stepHistory: vi.fn(),
    }),
  }
})

describe('useDirectoryNavigation', () => {
  const mockOnNavigateComplete = vi.fn()
  const sessionId = 'session-1'
  const currentPath = '/home/user'

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.navigate.mockResolvedValue(undefined)
  })

  it('should navigate to a new path', async () => {
    const { result } = renderHook(() =>
      useDirectoryNavigation(sessionId, currentPath, mockOnNavigateComplete),
    )
    await act(async () => {
      await result.current.handleNavigate('/home/user/documents')
    })
    expect(mocks.navigate).toHaveBeenCalledWith('session-1', '/home/user/documents')
    expect(mockOnNavigateComplete).toHaveBeenCalled()
  })

  it('should navigate into directory on double click', () => {
    const dirFile: FileInfo = {
      name: 'documents',
      type: 'directory',
      size: 0,
      modifyTime: 0,
      permissions: '',
      owner: '',
      absolutePath: '/home/user/documents',
      isHidden: false,
    }
    const { result } = renderHook(() =>
      useDirectoryNavigation(sessionId, currentPath, mockOnNavigateComplete),
    )
    act(() => {
      result.current.handleDoubleClick(dirFile)
    })
    expect(mocks.navigate).toHaveBeenCalledWith('session-1', '/home/user/documents')
  })

  it('should not navigate on double click for files', () => {
    const file: FileInfo = {
      name: 'readme.txt',
      type: 'file',
      size: 100,
      modifyTime: 0,
      permissions: '',
      owner: '',
      absolutePath: '/home/user/readme.txt',
      isHidden: false,
    }
    const { result } = renderHook(() =>
      useDirectoryNavigation(sessionId, currentPath, mockOnNavigateComplete),
    )
    act(() => {
      result.current.handleDoubleClick(file)
    })
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('should navigate to parent directory', () => {
    const { result } = renderHook(() =>
      useDirectoryNavigation(sessionId, currentPath, mockOnNavigateComplete),
    )
    act(() => {
      result.current.handleParentDirectory()
    })
    expect(mocks.navigate).toHaveBeenCalledWith('session-1', '/home')
  })

  it('should not navigate up from root', () => {
    const { result } = renderHook(() =>
      useDirectoryNavigation(sessionId, '/', mockOnNavigateComplete),
    )
    act(() => {
      result.current.handleParentDirectory()
    })
    expect(mocks.navigate).not.toHaveBeenCalled()
  })
})
