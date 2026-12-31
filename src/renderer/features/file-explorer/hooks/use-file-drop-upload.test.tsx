import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useFileDropUpload } from './use-file-drop-upload.js'

const mocks = vi.hoisted(() => ({
  getPathForFile: vi.fn<(file: File) => string>(),
}))

vi.mock('../../../api/dialog.js', () => ({
  dialogApi: { getPathForFile: mocks.getPathForFile },
}))

function Harness({
  onDropFiles,
}: {
  onDropFiles: (filePaths: string[], folderPaths: string[]) => void
}) {
  const drop = useFileDropUpload(onDropFiles)
  return (
    <div
      data-testid="drop-zone"
      data-dragging={drop.isDragOver ? 'true' : 'false'}
      onDragOver={drop.handleDragOver}
      onDragLeave={drop.handleDragLeave}
      onDrop={drop.handleDrop}
    />
  )
}

const dragEvent = (types: string[]) => ({ dataTransfer: { types, items: [] } })

describe('useFileDropUpload', () => {
  it('外部文件拖入时显示拖拽态，离开后清除', () => {
    render(<Harness onDropFiles={vi.fn()} />)
    const zone = screen.getByTestId('drop-zone')

    fireEvent.dragOver(zone, dragEvent(['Files']))
    expect(zone.getAttribute('data-dragging')).toBe('true')

    fireEvent.dragLeave(zone, dragEvent(['Files']))
    expect(zone.getAttribute('data-dragging')).toBe('false')
  })

  it('放下时把文件与文件夹路径分开交给上传入口', () => {
    const onDropFiles = vi.fn()
    mocks.getPathForFile.mockImplementation((file: File) =>
      file.name === 'folder' ? '/folder' : '/a.txt',
    )
    render(<Harness onDropFiles={onDropFiles} />)
    const zone = screen.getByTestId('drop-zone')
    const items = [
      {
        webkitGetAsEntry: () => ({ isDirectory: true }),
        getAsFile: () => new File([], 'folder'),
      },
      {
        webkitGetAsEntry: () => ({ isDirectory: false }),
        getAsFile: () => new File([], 'a.txt'),
      },
    ]

    fireEvent.dragOver(zone, { dataTransfer: { types: ['Files'], items } })
    fireEvent.drop(zone, { dataTransfer: { types: ['Files'], items } })

    expect(onDropFiles).toHaveBeenCalledWith(['/a.txt'], ['/folder'])
    expect(zone.getAttribute('data-dragging')).toBe('false')
  })

  it('内部拖拽（私有 MIME）不触发上传', () => {
    const onDropFiles = vi.fn()
    render(<Harness onDropFiles={onDropFiles} />)
    const zone = screen.getByTestId('drop-zone')
    const event = dragEvent(['application/x-rivet-paths'])

    fireEvent.dragOver(zone, event)
    fireEvent.drop(zone, event)

    expect(zone.getAttribute('data-dragging')).toBe('false')
    expect(onDropFiles).not.toHaveBeenCalled()
  })

  it('拿不到本地路径时不触发上传', () => {
    const onDropFiles = vi.fn()
    mocks.getPathForFile.mockReturnValue('')
    render(<Harness onDropFiles={onDropFiles} />)
    const zone = screen.getByTestId('drop-zone')
    const items = [
      {
        webkitGetAsEntry: () => ({ isDirectory: false }),
        getAsFile: () => new File([], 'a.txt'),
      },
    ]

    fireEvent.drop(zone, { dataTransfer: { types: ['Files'], items } })

    expect(onDropFiles).not.toHaveBeenCalled()
  })
})
