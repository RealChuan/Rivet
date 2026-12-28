import { fireEvent, render, screen, within } from '@testing-library/react'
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

const videoFile: FileInfo = {
  name: 'movie.mp4',
  type: 'file',
  size: 4096,
  modifyTime: 20,
  absolutePath: '/videos/movie.mp4',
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
  configuredPlayers: ['mpv', 'vlc'] as const,
  onPlayWithPlayer: vi.fn(),
  onConfigurePlayers: vi.fn(),
  onCopyPlayAddress: vi.fn(),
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
  async function openMore() {
    const trigger = await screen.findByTestId('context-more')
    fireEvent.keyDown(trigger, { key: 'ArrowRight' })
    return trigger
  }

  it('SFTP 单个文件夹在更多菜单显示快速删除并回传该文件夹', async () => {
    const onFastDelete = vi.fn()
    renderMenu({ files: [directory], onFastDelete })
    await openMore()

    const item = await screen.findByTestId('context-fast-delete')
    fireEvent.click(item)

    expect(onFastDelete).toHaveBeenCalledWith(directory)
  })

  it('SFTP 任意条目都能在更多菜单快速复制并按选择回传', async () => {
    const onFastCopyTo = vi.fn()
    renderMenu({ files: [file], onFastCopyTo })
    await openMore()

    const item = await screen.findByTestId('context-fast-copy')
    fireEvent.click(item)

    expect(onFastCopyTo).toHaveBeenCalledWith([file])
  })

  it('文件在更多菜单不显示快速删除', async () => {
    renderMenu({ files: [file] })
    await openMore()

    await screen.findByTestId('context-fast-copy')
    expect(screen.queryByTestId('context-fast-delete')).toBeNull()
  })

  it('非 SFTP 不显示快速操作入口', async () => {
    renderMenu({ files: [directory], isSftp: false })
    await openMore()

    await screen.findByTestId('context-bookmark')
    expect(screen.queryByTestId('context-fast-copy')).toBeNull()
    expect(screen.queryByTestId('context-fast-delete')).toBeNull()
  })

  it('多选文件夹不显示快速删除', async () => {
    renderMenu({ files: [directory, otherDirectory] })
    await openMore()

    await screen.findByTestId('context-fast-copy')
    expect(screen.queryByTestId('context-fast-delete')).toBeNull()
  })
})

describe('FileExplorerContextMenu 更多菜单', () => {
  async function openMore() {
    const trigger = await screen.findByTestId('context-more')
    fireEvent.keyDown(trigger, { key: 'ArrowRight' })
    return trigger
  }

  const secondFile: FileInfo = {
    ...file,
    name: 'b.txt',
    absolutePath: '/b.txt',
  }

  it('一级菜单顶部为横向高频操作栏，下方含下载、转移、路径、属性与更多', async () => {
    const onProperties = vi.fn()
    renderMenu({ files: [file], onProperties })

    await screen.findByTestId('context-properties')
    const primary = screen.getByTestId('context-primary-actions')
    expect(within(primary).getByTestId('context-rename')).toBeTruthy()
    expect(within(primary).getByTestId('context-delete')).toBeTruthy()
    expect(within(primary).queryByTestId('context-properties')).toBeNull()

    const labels = screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())
    expect(labels).toEqual([
      'file.action.cut',
      'file.action.copy',
      'file.action.rename',
      'common.action.delete',
      'file.action.download',
      'file.action.copyTo',
      'file.action.moveTo',
      'file.action.copyPath',
      'file.action.properties',
      'file.action.more',
    ])

    fireEvent.click(screen.getByTestId('context-properties'))
    expect(onProperties).toHaveBeenCalledWith(file)
  })

  it('一级菜单的复制路径可直接触发', async () => {
    const onCopyPath = vi.fn()
    renderMenu({ files: [file], onCopyPath })

    fireEvent.click(await screen.findByTestId('context-copy-path'))
    expect(onCopyPath).toHaveBeenCalledWith([file])
  })

  it('复制到与移动到位于一级菜单并可直接触发', async () => {
    const onCopyTo = vi.fn()
    const { unmount } = render(
      <ContextMenuPrimitive.Root>
        <ContextMenuPrimitive.Trigger>menu-copy-to</ContextMenuPrimitive.Trigger>
        <FileExplorerContextMenu {...baseProps} files={[file]} onCopyTo={onCopyTo} />
      </ContextMenuPrimitive.Root>,
    )
    fireEvent.contextMenu(screen.getByText('menu-copy-to'))
    fireEvent.click(await screen.findByTestId('context-copy-to'))
    expect(onCopyTo).toHaveBeenCalledWith([file])
    unmount()

    const onMoveTo = vi.fn()
    renderMenu({ files: [file], onMoveTo })
    fireEvent.click(await screen.findByTestId('context-move-to'))
    expect(onMoveTo).toHaveBeenCalledWith([file])
  })

  it('多选时隐藏重命名与属性，更多菜单仍可用', async () => {
    renderMenu({ files: [file, secondFile] })

    await screen.findByTestId('context-delete')
    expect(screen.queryByTestId('context-rename')).toBeNull()
    expect(screen.queryByTestId('context-properties')).toBeNull()

    await openMore()
    expect(await screen.findByTestId('context-fast-copy')).toBeTruthy()
  })

  it('非 SFTP 普通单项或普通多选没有可放入更多的操作时不显示更多菜单', async () => {
    renderMenu({ files: [file], isSftp: false })

    await screen.findByTestId('context-delete')
    expect(screen.getByTestId('context-copy-to')).toBeTruthy()
    expect(screen.getByTestId('context-move-to')).toBeTruthy()
    expect(screen.queryByTestId('context-more')).toBeNull()
  })

  it('空白区一级菜单保留基础操作和复制路径，不再出现更多菜单', async () => {
    const onCopyPath = vi.fn()
    renderMenu({ files: [], isEmptyArea: true, onCopyPath })

    await screen.findByText('file.action.paste')
    expect(screen.getByText('file.action.newFolder')).toBeTruthy()
    expect(screen.getByText('file.action.uploadFiles')).toBeTruthy()
    expect(screen.getByText('file.action.uploadFolder')).toBeTruthy()
    expect(screen.queryByTestId('context-more')).toBeNull()

    fireEvent.click(screen.getByTestId('context-copy-path'))
    expect(onCopyPath).toHaveBeenCalledWith([])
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
    await screen.findByTestId('context-delete')
    expect(screen.queryByTestId('context-view-image')).toBeNull()
    unmount()

    renderMenu({
      files: [imageFile, { ...imageFile, name: 'b.png', absolutePath: '/photos/b.png' }],
    })
    await screen.findByTestId('context-delete')
    expect(screen.queryByTestId('context-view-image')).toBeNull()
  })
})

describe('FileExplorerContextMenu 播放', () => {
  async function openMore() {
    const trigger = await screen.findByTestId('context-more')
    fireEvent.keyDown(trigger, { key: 'ArrowRight' })
    return trigger
  }

  async function openPlayMenu() {
    const trigger = await screen.findByTestId('context-play')
    fireEvent.keyDown(trigger, { key: 'ArrowRight' })
    return trigger
  }

  it('shows configured players in the play submenu and copy address in more', async () => {
    const onPlayWithPlayer = vi.fn()
    const { unmount } = render(
      <ContextMenuPrimitive.Root>
        <ContextMenuPrimitive.Trigger>menu-play</ContextMenuPrimitive.Trigger>
        <FileExplorerContextMenu
          {...baseProps}
          files={[videoFile]}
          onPlayWithPlayer={onPlayWithPlayer}
        />
      </ContextMenuPrimitive.Root>,
    )
    fireEvent.contextMenu(screen.getByText('menu-play'))
    await openPlayMenu()
    expect(await screen.findByTestId('context-play-mpv')).toBeTruthy()
    expect(await screen.findByTestId('context-play-vlc')).toBeTruthy()
    fireEvent.click(screen.getByTestId('context-play-vlc'))
    expect(onPlayWithPlayer).toHaveBeenCalledWith(videoFile, 'vlc')
    unmount()

    const onCopyPlayAddress = vi.fn()
    renderMenu({ files: [videoFile], onCopyPlayAddress })
    await openMore()
    fireEvent.click(await screen.findByTestId('context-copy-play-url'))
    expect(onCopyPlayAddress).toHaveBeenCalledWith(videoFile)
  })

  it('shows a configure prompt when no player path is configured', async () => {
    const onConfigurePlayers = vi.fn()
    renderMenu({
      files: [videoFile],
      configuredPlayers: [],
      onConfigurePlayers,
    })

    await openPlayMenu()
    const item = await screen.findByTestId('context-configure-player')
    expect(screen.queryByTestId('context-play-mpv')).toBeNull()
    fireEvent.click(item)
    expect(onConfigurePlayers).toHaveBeenCalled()
  })

  it('hides the play submenu for non-media files, directories and multiple selections', async () => {
    const { unmount } = render(
      <ContextMenuPrimitive.Root>
        <ContextMenuPrimitive.Trigger>menu-a</ContextMenuPrimitive.Trigger>
        <FileExplorerContextMenu {...baseProps} files={[file]} />
      </ContextMenuPrimitive.Root>,
    )
    fireEvent.contextMenu(screen.getByText('menu-a'))
    await screen.findByTestId('context-delete')
    expect(screen.queryByTestId('context-play')).toBeNull()
    await openMore()
    await screen.findByTestId('context-fast-copy')
    expect(screen.queryByTestId('context-copy-play-url')).toBeNull()
    unmount()

    renderMenu({
      files: [videoFile, { ...videoFile, name: 'b.mp4', absolutePath: '/videos/b.mp4' }],
    })
    await screen.findByTestId('context-delete')
    expect(screen.queryByTestId('context-play')).toBeNull()
    await openMore()
    await screen.findByTestId('context-fast-copy')
    expect(screen.queryByTestId('context-copy-play-url')).toBeNull()
  })
})
