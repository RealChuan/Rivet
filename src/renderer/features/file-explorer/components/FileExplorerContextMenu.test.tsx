import { fireEvent, render, screen } from '@testing-library/react'
import { ContextMenu as ContextMenuPrimitive } from 'radix-ui'
import { type ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { type FileInfo } from '@shared/types/index.js'
import { FileExplorerContextMenu } from './FileExplorerContextMenu.js'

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

const directory: FileInfo = {
  name: 'cache',
  type: 'directory',
  size: 0,
  modifyTime: 0,
  absolutePath: '/cache',
  isHidden: false,
}

const otherDirectory: FileInfo = {
  ...directory,
  name: 'logs',
  absolutePath: '/logs',
}

const file: FileInfo = {
  name: 'a.txt',
  type: 'file',
  size: 1,
  modifyTime: 0,
  absolutePath: '/a.txt',
  isHidden: false,
}

const imageFile: FileInfo = {
  name: 'photo.png',
  type: 'file',
  size: 2048,
  modifyTime: 10,
  absolutePath: '/photos/photo.png',
  isHidden: false,
}

const baseProps: ComponentProps<typeof FileExplorerContextMenu> = {
  files: [],
  isEmptyArea: false,
  canPaste: false,
  onCopy: vi.fn(),
  onCut: vi.fn(),
  onPaste: vi.fn(),
  onCopyTo: vi.fn(),
  onMoveTo: vi.fn(),
  onDelete: vi.fn(),
  onFastCopyTo: vi.fn(),
  onFastDelete: vi.fn(),
  onRename: vi.fn(),
  onCreateFolder: vi.fn(),
  onUploadFiles: vi.fn(),
  onUploadFolder: vi.fn(),
  onDownload: vi.fn(),
  onViewImage: vi.fn(),
  onProperties: vi.fn(),
  onPermissions: vi.fn(),
  isSftp: true,
  onShareLink: vi.fn(),
  isS3: false,
  onCopyPath: vi.fn(),
  isBookmarked: () => false,
  onToggleBookmark: vi.fn(),
}

function renderMenu(overrides: Partial<ComponentProps<typeof FileExplorerContextMenu>>) {
  render(
    <ContextMenuPrimitive.Root>
      <ContextMenuPrimitive.Trigger>menu</ContextMenuPrimitive.Trigger>
      <FileExplorerContextMenu {...baseProps} {...overrides} />
    </ContextMenuPrimitive.Root>,
  )
  fireEvent.contextMenu(screen.getByText('menu'))
}

describe('FileExplorerContextMenu 快速操作', () => {
  async function openFastOps() {
    const trigger = await screen.findByTestId('context-fast-ops')
    fireEvent.keyDown(trigger, { key: 'ArrowRight' })
    return trigger
  }

  it('SFTP 单个文件夹显示快速删除并回传该文件夹', async () => {
    const onFastDelete = vi.fn()
    renderMenu({ files: [directory], onFastDelete })
    await openFastOps()

    const item = await screen.findByTestId('context-fast-delete')
    fireEvent.click(item)

    expect(onFastDelete).toHaveBeenCalledWith(directory)
  })

  it('SFTP 任意条目都能快速复制并按选择回传', async () => {
    const onFastCopyTo = vi.fn()
    renderMenu({ files: [file], onFastCopyTo })
    await openFastOps()

    const item = await screen.findByTestId('context-fast-copy')
    fireEvent.click(item)

    expect(onFastCopyTo).toHaveBeenCalledWith([file])
  })

  it('文件不显示快速删除', async () => {
    renderMenu({ files: [file] })
    await openFastOps()

    expect(screen.queryByTestId('context-fast-delete')).toBeNull()
  })

  it('非 SFTP 文件夹不显示快速操作入口', () => {
    renderMenu({ files: [directory], isSftp: false })
    expect(screen.queryByTestId('context-fast-ops')).toBeNull()
  })

  it('多选文件夹不显示快速删除', () => {
    renderMenu({ files: [directory, otherDirectory] })
    expect(screen.queryByTestId('context-fast-delete')).toBeNull()
  })
})

describe('FileExplorerContextMenu 图片查看', () => {
  it('shows the view item for a single viewable image and invokes onViewImage', async () => {
    const onViewImage = vi.fn()
    renderMenu({ files: [imageFile], onViewImage })

    const item = await screen.findByTestId('context-view-image')
    fireEvent.click(item)

    expect(onViewImage).toHaveBeenCalledWith(imageFile)
  })

  it('hides the view item for non-image files, directories and multiple selections', async () => {
    const { unmount } = render(
      <ContextMenuPrimitive.Root>
        <ContextMenuPrimitive.Trigger>menu-a</ContextMenuPrimitive.Trigger>
        <FileExplorerContextMenu {...baseProps} files={[file]} />
      </ContextMenuPrimitive.Root>,
    )
    fireEvent.contextMenu(screen.getByText('menu-a'))
    await screen.findByTestId('context-copy-path')
    expect(screen.queryByTestId('context-view-image')).toBeNull()
    unmount()

    renderMenu({
      files: [imageFile, { ...imageFile, name: 'b.png', absolutePath: '/photos/b.png' }],
    })
    await screen.findByTestId('context-copy-path')
    expect(screen.queryByTestId('context-view-image')).toBeNull()
  })
})
