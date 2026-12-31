import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import type { FileDragMove } from './use-file-drag-move.js'
import { FILE_DRAG_MIME } from './use-file-drag-move.js'
import { useFileItemDrag } from './use-file-item-drag.js'

const directory: FileInfo = {
  name: 'docs',
  type: 'directory',
  size: 0,
  modifyTime: 0,
  absolutePath: '/docs',
  isHidden: false,
}

const file: FileInfo = { ...directory, name: 'a.txt', type: 'file', absolutePath: '/a.txt' }

function Probe({ dragMove, entry }: { dragMove: FileDragMove; entry: FileInfo }) {
  const drag = useFileItemDrag(dragMove, entry)
  return (
    <div
      data-testid="target"
      data-drop={drag.dropState}
      data-dragging={String(drag.isDragging)}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
      onDragOver={drag.onDragOver}
      onDragLeave={drag.onDragLeave}
      onDrop={drag.onDrop}
    />
  )
}

function makeDragMove() {
  const beginDrag = vi.fn()
  const endDrag = vi.fn()
  const dragOver = vi.fn(() => true)
  const dragLeave = vi.fn()
  const dropOn = vi.fn()
  const dragMove: FileDragMove = {
    draggingPaths: new Set<string>(),
    dropTarget: null,
    beginDrag,
    endDrag,
    dragOver,
    dragLeave,
    dropOn,
  }
  return { dragMove, beginDrag, endDrag, dragOver, dragLeave, dropOn }
}

describe('useFileItemDrag', () => {
  it('派生投放与拖拽状态', () => {
    const mocks = makeDragMove()
    const dragMove: FileDragMove = {
      ...mocks.dragMove,
      draggingPaths: new Set(['/docs']),
      dropTarget: { path: '/docs', allowed: false },
    }
    render(<Probe dragMove={dragMove} entry={directory} />)
    const target = screen.getByTestId('target')

    expect(target.getAttribute('data-dragging')).toBe('true')
    expect(target.getAttribute('data-drop')).toBe('forbidden')
  })

  it('转发开始/结束拖拽', () => {
    const mocks = makeDragMove()
    render(<Probe dragMove={mocks.dragMove} entry={directory} />)
    const target = screen.getByTestId('target')

    fireEvent.dragStart(target, { dataTransfer: { types: [FILE_DRAG_MIME] } })
    fireEvent.dragEnd(target)

    expect(mocks.beginDrag).toHaveBeenCalledWith(expect.anything(), directory)
    expect(mocks.endDrag).toHaveBeenCalled()
  })

  it('目录仅在私有 MIME 下接受拖拽悬停', () => {
    const mocks = makeDragMove()
    render(<Probe dragMove={mocks.dragMove} entry={directory} />)
    const target = screen.getByTestId('target')

    fireEvent.dragOver(target, { dataTransfer: { types: ['Files'] } })
    expect(mocks.dragOver).not.toHaveBeenCalled()

    const notCancelled = fireEvent.dragOver(target, {
      dataTransfer: { types: [FILE_DRAG_MIME], dropEffect: 'none' },
    })
    expect(notCancelled).toBe(false)
    expect(mocks.dragOver).toHaveBeenCalledWith(directory)
  })

  it('目录忽略非私有 MIME 的投放，不拦截事件', () => {
    const mocks = makeDragMove()
    render(<Probe dragMove={mocks.dragMove} entry={directory} />)
    const target = screen.getByTestId('target')

    const notCancelled = fireEvent.drop(target, { dataTransfer: { types: ['Files'] } })

    expect(notCancelled).toBe(true)
    expect(mocks.dropOn).not.toHaveBeenCalled()
  })

  it('非目录忽略悬停/离开/投放，目录投放转发 dropOn', () => {
    const fileMocks = makeDragMove()
    render(<Probe dragMove={fileMocks.dragMove} entry={file} />)
    const fileTarget = screen.getByTestId('target')
    fireEvent.dragOver(fileTarget, { dataTransfer: { types: [FILE_DRAG_MIME] } })
    fireEvent.dragLeave(fileTarget)
    fireEvent.drop(fileTarget, { dataTransfer: { types: [FILE_DRAG_MIME] } })
    expect(fileMocks.dragOver).not.toHaveBeenCalled()
    expect(fileMocks.dragLeave).not.toHaveBeenCalled()
    expect(fileMocks.dropOn).not.toHaveBeenCalled()

    const dirMocks = makeDragMove()
    render(<Probe dragMove={dirMocks.dragMove} entry={directory} />)
    const targets = screen.getAllByTestId('target')
    const dirTarget = targets[targets.length - 1]
    if (!dirTarget) throw new Error('missing directory target')
    fireEvent.dragLeave(dirTarget)
    const notCancelled = fireEvent.drop(dirTarget, {
      dataTransfer: { types: [FILE_DRAG_MIME] },
    })
    expect(dirMocks.dragLeave).toHaveBeenCalled()
    expect(notCancelled).toBe(false)
    expect(dirMocks.dropOn).toHaveBeenCalledWith(directory)
  })
})
