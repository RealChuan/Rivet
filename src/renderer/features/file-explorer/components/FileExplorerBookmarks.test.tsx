import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FileExplorerBookmarks } from './FileExplorerBookmarks.js'

const mocks = vi.hoisted(() => ({
  paths: [] as string[],
  toggleBookmark: vi.fn(),
  navigate: vi.fn(),
}))

vi.mock('../hooks/index.js', () => ({
  useConnectionBookmarks: () => ({
    paths: mocks.paths,
    bookmarkedPaths: new Set(mocks.paths),
    toggleBookmark: mocks.toggleBookmark,
  }),
  useNavigateToDirectory: () => ({ navigate: mocks.navigate }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.paths = []
  mocks.navigate.mockResolvedValue(true)
})

describe('FileExplorerBookmarks', () => {
  it('可按当前目录一键加入或移除书签', async () => {
    render(<FileExplorerBookmarks sessionId="s1" currentPath="/a/b" />)

    await userEvent.click(screen.getByTestId('bookmark-menu'))
    const toggle = await screen.findByTestId('bookmark-current-toggle')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    await userEvent.click(toggle)
    expect(mocks.toggleBookmark).toHaveBeenCalledWith('/a/b')
  })

  it('书签列表展示名称与完整路径，标记当前目录并支持跳转', async () => {
    mocks.paths = ['/a/b', '/x/y']
    render(<FileExplorerBookmarks sessionId="s1" currentPath="/a/b" />)

    await userEvent.click(screen.getByTestId('bookmark-menu'))
    const toggle = await screen.findByTestId('bookmark-current-toggle')
    expect(toggle.getAttribute('aria-pressed')).toBe('true')

    const items = screen.getAllByTestId('bookmark-item')
    expect(items).toHaveLength(2)
    expect(items[0]?.getAttribute('aria-current')).toBe('page')
    expect(items[0]?.textContent).toBe('b/a/b')
    expect(items[1]?.textContent).toBe('y/x/y')
    expect(items[1]?.getAttribute('aria-current')).toBeNull()

    await userEvent.click(items[1] ?? document.body)
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/x/y'))
  })
})
