import { screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithQueryClient } from '../../../test-utils/render-with-query-client.js'
import { useNavigationHistoryStore } from '../stores/navigation-history.js'
import { FileExplorerAddressBar } from './FileExplorerAddressBar.js'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  updateCurrentPath: vi.fn(),
  markSessionStale: vi.fn<(sessionId: string) => Promise<void>>(),
  addToast: vi.fn(),
  setAddressEditing: vi.fn(),
  editing: true,
  bookmarks: [] as string[],
  toggleBookmark: vi.fn(),
}))

vi.mock('../../../stores/index.js', () => ({
  useUiStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      addressEditingSessionId: mocks.editing ? 's1' : null,
      setAddressEditing: mocks.setAddressEditing,
      addToast: mocks.addToast,
    }),
}))

vi.mock('../../session/stores/session.js', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ updateCurrentPath: mocks.updateCurrentPath }),
}))

vi.mock('../hooks/index.js', () => ({
  useDirectoryInvalidation: () => ({ markSessionStale: mocks.markSessionStale }),
  useDirectoryNavigationCommand: () => ({
    navigate: (sessionId: string, path: string) => {
      mocks.updateCurrentPath(sessionId, path)
      return mocks.markSessionStale(sessionId)
    },
    goParent: vi.fn(),
    stepHistory: vi.fn(),
  }),
  useNavigateToDirectory: () => ({ navigate: mocks.navigate }),
  useConnectionBookmarks: () => ({
    paths: mocks.bookmarks,
    bookmarkedPaths: new Set(mocks.bookmarks),
    toggleBookmark: mocks.toggleBookmark,
  }),
}))

vi.mock('./FileExplorerBookmarks.js', () => ({ default: () => null }))

const typeAddress = async (value: string) => {
  const input = screen.getByTestId('address-input')
  await userEvent.clear(input)
  await userEvent.type(input, `${value}{Enter}`)
}

const renderBar = () =>
  renderWithQueryClient(
    <FileExplorerAddressBar sessionId="s1" connectionId="c1" currentPath="/old" />,
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.editing = true
  mocks.bookmarks = []
  mocks.navigate.mockResolvedValue(true)
  useNavigationHistoryStore.setState({ histories: {} })
})

describe('FileExplorerAddressBar', () => {
  it('合法路径交给跳转入口，成功后退出编辑', async () => {
    renderBar()

    await typeAddress('/new')

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/new'))
    await waitFor(() => expect(mocks.setAddressEditing).toHaveBeenCalledWith(null))
  })

  it('跳转失败时保持编辑状态，路径不被写回', async () => {
    mocks.navigate.mockResolvedValue(false)
    renderBar()

    await typeAddress('/missing')

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled())
    expect(mocks.setAddressEditing).not.toHaveBeenCalled()
    expect(mocks.updateCurrentPath).not.toHaveBeenCalled()
  })

  it('相对路径与含 .. 的路径在本地就被拒绝并就地提示', async () => {
    renderBar()

    await typeAddress('relative')
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(screen.getByTestId('address-error').textContent).toBe('fileExplorerList.invalidAddress')

    await userEvent.clear(screen.getByTestId('address-input'))
    await userEvent.type(screen.getByTestId('address-input'), '/a/../b{Enter}')
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(screen.getByTestId('address-error')).not.toBeNull()
    expect(mocks.addToast).not.toHaveBeenCalled()
  })

  it('打开编辑态时展示最近访问与书签，点击建议直接跳转', async () => {
    mocks.bookmarks = ['/books/docs']
    useNavigationHistoryStore.setState({
      histories: { c1: { paths: ['/', '/recent', '/old'], index: 2 } },
    })
    renderBar()

    const suggestions = screen.getAllByTestId('address-suggestion')
    expect(suggestions.map((item) => item.textContent)).toEqual(['recent/', '//', 'docs/books'])

    await userEvent.click(suggestions[0] ?? document.body)
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/recent'))
    expect(mocks.setAddressEditing).toHaveBeenCalledWith(null)
  })

  it('输入路径前缀时按本地已知路径补全，支持方向键选择', async () => {
    mocks.bookmarks = ['/books/docs']
    renderBar()
    const input = screen.getByTestId('address-input')
    await userEvent.clear(input)
    await userEvent.type(input, '/bo')

    const options = screen.getAllByTestId('address-suggestion')
    expect(options).toHaveLength(1)
    expect(options[0]?.textContent).toBe('docs/books')

    await userEvent.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/books/docs'))
  })

  it('输入当前路径时直接退出编辑，不发起跳转', async () => {
    renderBar()

    await typeAddress('/old')

    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(mocks.setAddressEditing).toHaveBeenCalledWith(null)
  })

  it('失去焦点时退出编辑状态', async () => {
    renderBar()

    await userEvent.click(screen.getByTestId('address-input'))
    await userEvent.tab()

    await waitFor(() => expect(mocks.setAddressEditing).toHaveBeenCalledWith(null))
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('面包屑跳转直接改路径并标记陈旧', async () => {
    mocks.editing = false
    renderBar()
    // 第一个按钮是面包屑的根目录，点击不需要 stat。
    const [rootButton] = screen.getAllByRole('button')
    if (!rootButton) throw new Error('breadcrumb root button not found')
    await userEvent.click(rootButton)

    expect(mocks.updateCurrentPath).toHaveBeenCalledWith('s1', '/')
    expect(mocks.markSessionStale).toHaveBeenCalledWith('s1')
  })
})
