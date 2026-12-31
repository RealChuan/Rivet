import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { useFileDragMove } from './use-file-drag-move.js'
import { useSelection } from './use-selection.js'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  move: vi.fn(),
  invalidateSession: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  setOperating: vi.fn(),
  addToast: vi.fn(),
}))

vi.mock('../../../api/protocol.js', () => ({
  protocolApi: { list: mocks.list, move: mocks.move },
}))

vi.mock('./use-directory-invalidation.js', () => ({
  useDirectoryInvalidation: () => ({
    invalidateSession: mocks.invalidateSession,
    markSessionStale: vi.fn(),
    invalidatePath: vi.fn(),
  }),
}))

vi.mock('../../../stores/index.js', () => ({
  useUiStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ addToast: mocks.addToast }),
}))

vi.mock('../../session/stores/session.js', () => ({
  useSessionStore: { getState: () => ({ setOperating: mocks.setOperating }) },
}))

const source: FileInfo = {
  name: 'a.txt',
  type: 'file',
  size: 1,
  modifyTime: 0,
  absolutePath: '/src/a.txt',
  isHidden: false,
}

const target: FileInfo = {
  name: 'target',
  type: 'directory',
  size: 0,
  modifyTime: 0,
  absolutePath: '/target',
  isHidden: false,
}

const entries = [source]

function Probe() {
  const selection = useSelection(entries)
  const drag = useFileDragMove('s1', selection)
  return (
    <div>
      <div data-testid="source" onDragStart={(e) => drag.beginDrag(e, source)} />
      <div data-testid="target" onDrop={() => drag.dropOn(target)} />
    </div>
  )
}

const dragSourceToTarget = () => {
  render(<Probe />)
  fireEvent.dragStart(screen.getByTestId('source'), {
    dataTransfer: { effectAllowed: '', setData: vi.fn(), setDragImage: vi.fn() },
  })
  fireEvent.drop(screen.getByTestId('target'))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.invalidateSession.mockResolvedValue(undefined)
})

describe('useFileDragMove dropOn', () => {
  it('目标目录已有同名条目时整批拒绝并提示冲突', async () => {
    mocks.list.mockResolvedValue([{ ...source, absolutePath: '/target/a.txt' }])

    dragSourceToTarget()

    await waitFor(() =>
      expect(mocks.addToast).toHaveBeenCalledWith({
        type: 'error',
        message: 'fileExplorerList.moveConflict',
      }),
    )
    expect(mocks.move).not.toHaveBeenCalled()
    expect(mocks.setOperating).not.toHaveBeenCalled()
  })

  it('无冲突时移动条目、刷新目录且不弹成功提示', async () => {
    mocks.list.mockResolvedValue([])
    mocks.move.mockResolvedValue([])

    dragSourceToTarget()

    await waitFor(() =>
      expect(mocks.move).toHaveBeenCalledWith('s1', [
        { file: source, targetPath: '/target/a.txt' },
      ]),
    )
    await waitFor(() => expect(mocks.invalidateSession).toHaveBeenCalledWith('s1'))
    expect(mocks.setOperating).toHaveBeenCalledWith('s1', true)
    expect(mocks.setOperating).toHaveBeenCalledWith('s1', false)
    expect(mocks.addToast).not.toHaveBeenCalled()
  })
})
