import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import FileExplorerToolbar from './FileExplorerToolbar.js'

const mocks = vi.hoisted(() => ({
  handleCreateFolder: vi.fn(),
}))

vi.mock('../../session/stores/session.js', () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({ sessions: [{ sessionId: 's1', connectionId: 'c1', currentPath: '/docs' }] }),
}))

vi.mock('../../session/stores/connection.js', () => ({
  useConnectionStore: (selector: (state: unknown) => unknown) =>
    selector({ connections: [{ id: 'c1', protocol: 'sftp' }] }),
}))

vi.mock('../../terminal/index.js', () => ({
  useTerminalStore: (selector: (state: unknown) => unknown) =>
    selector({ toggle: vi.fn(), isOpen: false }),
}))

vi.mock('../hooks/index.js', () => ({
  useTransferDialog: () => ({
    openFilePicker: vi.fn(),
    openFolderPicker: vi.fn(),
    openDownloadDialog: vi.fn(),
  }),
  useFolderCreation: () => ({ handleCreateFolder: mocks.handleCreateFolder }),
}))

vi.mock('./FileExplorerFilter.js', () => ({ default: () => null }))
vi.mock('./FileKindFilter.js', () => ({ default: () => null }))
vi.mock('./FileSortControls.js', () => ({ default: () => null }))
vi.mock('./FileViewControls.js', () => ({ default: () => null }))

describe('FileExplorerToolbar', () => {
  it('新建文件夹按钮把打开请求交给外部单一入口', async () => {
    const onRequestNewFolder = vi.fn()
    render(
      <FileExplorerToolbar
        sessionId="s1"
        filter={{ query: '', kind: undefined }}
        onQueryChange={vi.fn()}
        onKindChange={vi.fn()}
        onRequestNewFolder={onRequestNewFolder}
      />,
    )

    await userEvent.click(screen.getByTestId('toolbar-new-folder'))

    expect(onRequestNewFolder).toHaveBeenCalledTimes(1)
    expect(mocks.handleCreateFolder).not.toHaveBeenCalled()
  })
})
