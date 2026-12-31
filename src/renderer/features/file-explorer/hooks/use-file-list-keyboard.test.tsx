import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { FILE_VIEW_LAYOUT } from '@shared/constants/index.js'
import type { SelectionModel } from './use-selection.js'
import { type FileListKeyboardOptions, useFileListKeyboard } from './use-file-list-keyboard.js'

const files: FileInfo[] = [
  {
    name: 'alpha.txt',
    type: 'file',
    size: 1,
    modifyTime: 0,
    absolutePath: '/alpha.txt',
    isHidden: false,
  },
  {
    name: 'beta.txt',
    type: 'file',
    size: 1,
    modifyTime: 0,
    absolutePath: '/beta.txt',
    isHidden: false,
  },
]

const makeSelection = (overrides: Partial<SelectionModel> = {}): SelectionModel => ({
  selectedPaths: new Set<string>(),
  anchorPath: null,
  focusedPath: null,
  selectedEntries: [],
  isSelected: () => false,
  select: vi.fn(),
  replace: vi.fn(),
  selectAll: vi.fn(),
  clear: vi.fn(),
  moveFocus: vi.fn(),
  focusEdge: vi.fn(),
  moveCursor: vi.fn(),
  moveCursorTo: vi.fn(),
  toggleFocused: vi.fn(),
  focus: vi.fn(),
  ...overrides,
})

const makeActions = (
  overrides: Partial<FileListKeyboardOptions['actions']> = {},
): FileListKeyboardOptions['actions'] => ({
  clearFilter: vi.fn(),
  copyPath: vi.fn(),
  copy: vi.fn(),
  cut: vi.fn(),
  paste: vi.fn(),
  canPaste: true,
  deleteFiles: vi.fn(),
  rename: vi.fn(),
  activate: vi.fn(),
  parentDirectory: vi.fn(),
  ...overrides,
})

const makeOptions = (
  overrides: Partial<FileListKeyboardOptions> = {},
): FileListKeyboardOptions => ({
  files,
  selection: makeSelection(),
  currentPath: '/',
  isFilterActive: false,
  layout: FILE_VIEW_LAYOUT.DETAILS,
  columns: 1,
  rowHeight: 32,
  scrollRef: { current: null },
  listElementRef: { current: null },
  actions: makeActions(),
  ...overrides,
})

function Harness({ options }: { options: FileListKeyboardOptions }) {
  const keyboard = useFileListKeyboard(options)
  return (
    <div
      data-testid="list"
      tabIndex={0}
      onKeyDown={keyboard.handleKeyDown}
      onCompositionStart={keyboard.handleCompositionStart}
      onCompositionUpdate={keyboard.handleCompositionUpdate}
      onCompositionEnd={keyboard.handleCompositionEnd}
    >
      {keyboard.typeAheadHint}
    </div>
  )
}

describe('useFileListKeyboard', () => {
  it('键入字符按前缀选中匹配项并显示提示', () => {
    const selection = makeSelection()
    render(<Harness options={makeOptions({ selection })} />)

    fireEvent.keyDown(screen.getByTestId('list'), { key: 'b' })

    expect(selection.select).toHaveBeenCalledWith('/beta.txt', { ctrl: false, shift: false })
    expect(screen.getByTestId('list').textContent).toBe('b')
  })

  it('Escape 优先清除过滤，否则清空选择', () => {
    const selection = makeSelection()
    const clearFilter = vi.fn()
    const { rerender } = render(
      <Harness
        options={makeOptions({
          selection,
          isFilterActive: true,
          actions: makeActions({ clearFilter }),
        })}
      />,
    )

    fireEvent.keyDown(screen.getByTestId('list'), { key: 'Escape' })
    expect(clearFilter).toHaveBeenCalledTimes(1)
    expect(selection.clear).not.toHaveBeenCalled()

    rerender(<Harness options={makeOptions({ selection, isFilterActive: false })} />)
    fireEvent.keyDown(screen.getByTestId('list'), { key: 'Escape' })
    expect(selection.clear).toHaveBeenCalledTimes(1)
  })

  it('方向键、Enter 与 Backspace 映射到选择与导航动作', () => {
    const selection = makeSelection({ focusedPath: '/alpha.txt' })
    const actions = makeActions()
    render(<Harness options={makeOptions({ selection, actions })} />)
    const list = screen.getByTestId('list')

    fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(selection.moveFocus).toHaveBeenCalledWith(1, { extend: false })

    fireEvent.keyDown(list, { key: 'ArrowDown', shiftKey: true })
    expect(selection.moveFocus).toHaveBeenCalledWith(1, { extend: true })

    fireEvent.keyDown(list, { key: 'ArrowDown', ctrlKey: true })
    expect(selection.moveCursor).toHaveBeenCalledWith(1)

    fireEvent.keyDown(list, { key: 'Enter' })
    expect(actions.activate).toHaveBeenCalledWith(files[0])

    fireEvent.keyDown(list, { key: 'Backspace' })
    expect(actions.parentDirectory).toHaveBeenCalledTimes(1)
  })

  it('复制、剪切、粘贴、删除、重命名接到对应动作', () => {
    const selection = makeSelection({
      focusedPath: '/alpha.txt',
      selectedEntries: [files[0] as FileInfo],
    })
    const actions = makeActions()
    render(<Harness options={makeOptions({ selection, actions })} />)
    const list = screen.getByTestId('list')

    fireEvent.keyDown(list, { key: 'c', ctrlKey: true })
    expect(actions.copy).toHaveBeenCalledWith(selection.selectedEntries)

    fireEvent.keyDown(list, { key: 'x', ctrlKey: true })
    expect(actions.cut).toHaveBeenCalledWith(selection.selectedEntries)

    fireEvent.keyDown(list, { key: 'v', ctrlKey: true })
    expect(actions.paste).toHaveBeenCalledWith('/')

    fireEvent.keyDown(list, { key: 'Delete' })
    expect(actions.deleteFiles).toHaveBeenCalledWith(selection.selectedEntries)

    fireEvent.keyDown(list, { key: 'F2' })
    expect(actions.rename).toHaveBeenCalledWith(files[0])
  })

  it('输入框与按钮上的按键不触发列表快捷键', () => {
    const selection = makeSelection()
    render(
      <div>
        <Harness options={makeOptions({ selection })} />
        <input data-testid="input" />
        <button data-testid="button" type="button">
          btn
        </button>
      </div>,
    )

    fireEvent.keyDown(screen.getByTestId('input'), { key: 'ArrowDown' })
    fireEvent.keyDown(screen.getByTestId('button'), { key: 'ArrowDown' })

    expect(selection.moveFocus).not.toHaveBeenCalled()
  })
})
