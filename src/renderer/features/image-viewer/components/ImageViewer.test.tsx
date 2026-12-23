import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { imageApi, type imageApi as ImageApiType } from '../../../api/image.js'
import { useUiStore } from '../../../stores/index.js'
import { ThumbnailService } from '../utils/thumbnail-service.js'
import { ImageViewer } from './ImageViewer.js'

vi.mock('../../../api/image.js', async (importOriginal) => {
  const actual = await importOriginal<{ imageApi: typeof ImageApiType }>()
  return {
    imageApi: {
      ...actual.imageApi,
      getThumbnail: vi.fn(() => Promise.resolve(null)),
      putThumbnail: vi.fn(() => Promise.resolve()),
      setActive: vi.fn(() => Promise.resolve({ cached: true })),
      saveAs: vi.fn(() => Promise.resolve({ canceled: false, filePath: '/tmp/saved.png' })),
    },
  }
})

function imageFile(name: string, modifyTime = 1): FileInfo {
  return {
    name,
    type: 'file',
    size: 5,
    modifyTime,
    absolutePath: `/photos/${name}`,
    isHidden: false,
  }
}

const FILE_A = imageFile('a.png', 1)
const FILE_B = imageFile('b.png', 2)
const FILE_C = imageFile('c.png', 3)
const FILES = [FILE_A, FILE_B, FILE_C]

function createTestThumbnailService(): ThumbnailService {
  return new ThumbnailService({
    getThumbnail: () => new Promise<Uint8Array | null>(() => undefined),
    putThumbnail: () => Promise.resolve(),
    sourceUrl: (sessionId, file) => imageApi.sourceUrl(sessionId, file),
    generate: () => Promise.resolve(new Blob([new Uint8Array([1])], { type: 'image/webp' })),
    fetchBlob: () => Promise.resolve(new Blob([new Uint8Array([1])])),
    encodeDataUrl: () => 'data:thumb',
  })
}

const addToast = vi.fn()

function renderViewer(
  options: {
    files?: FileInfo[]
    initialPath?: string
    onDeleteImage?: (file: FileInfo) => Promise<boolean>
  } = {},
) {
  const files = options.files ?? FILES
  const onClose = vi.fn()
  const thumbnailService = createTestThumbnailService()
  const view = render(
    <ImageViewer
      sessionId="s1"
      files={files}
      initialPath={options.initialPath ?? '/photos/a.png'}
      onClose={onClose}
      thumbnailService={thumbnailService}
      onDeleteImage={options.onDeleteImage}
    />,
  )
  return { ...view, onClose, thumbnailService, files }
}

function isDisabled(element: HTMLElement): boolean {
  return (element as HTMLButtonElement).disabled
}

function mainImage(): HTMLImageElement {
  return screen.getByTestId<HTMLImageElement>('image-viewer-image')
}

async function loadMainImage(width = 1200, height = 800): Promise<void> {
  const img = mainImage()
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true })
  fireEvent.load(img)
  await waitFor(() => expect(screen.getByText(`${width} × ${height}`)).not.toBeNull())
}

function railItem(name: string): HTMLElement {
  const rail = screen.getByTestId('image-sidebar')
  const item = within(rail).getByText(name).closest('[data-testid="image-sidebar-item"]')
  if (!(item instanceof HTMLElement)) throw new Error(`rail item not found: ${name}`)
  return item
}

beforeEach(() => {
  addToast.mockReset()
  useUiStore.setState({ addToast })
  vi.mocked(imageApi.setActive).mockResolvedValue({ cached: true })
  vi.mocked(imageApi.saveAs).mockResolvedValue({ canceled: false, filePath: '/tmp/saved.png' })
})

describe('ImageViewer', () => {
  it('renders filename, rail list, counter and disabled save button while loading', () => {
    renderViewer()

    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('data-layout')).toBe('flush')
    expect(dialog.className).toContain('bg-glass-bg')
    expect(dialog.className).toContain('shadow-dialog')
    expect(screen.getByTestId('dialog-resize-handle')).not.toBeNull()
    expect(screen.getByTestId('image-viewer-stage').getAttribute('style')).toContain(
      '--viewer-stage-from',
    )
    expect(screen.getByTestId('image-sidebar').className).toContain('bg-bg-secondary')

    expect(screen.getAllByText('a.png').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('image-sidebar-item')).toHaveLength(3)
    expect(screen.getByTestId('image-position').textContent).toBe('01 / 03')
    expect(screen.getByText('imageViewer.info.title')).not.toBeNull()
    expect(screen.getByText('PNG')).not.toBeNull()
    expect(screen.getByText('imageViewer.loading')).not.toBeNull()
    expect(isDisabled(screen.getByRole('button', { name: 'imageViewer.saveAs' }))).toBe(true)
    expect(screen.getAllByText('5 B')).toHaveLength(1)
    const closeButton = screen.getByRole('button', { name: 'common.close' })
    expect(closeButton.parentElement?.className).toContain('absolute')
    expect(closeButton.parentElement?.className).toContain('right-2.5')
    expect(closeButton.parentElement?.className).toContain('top-2.5')
    expect(screen.getByRole('button', { name: 'imageViewer.hideSidebar' })).not.toBeNull()
    expect(screen.queryByRole('banner')).toBeNull()
    const dock = screen.getByTestId('image-viewer-dock')
    expect(within(dock).getByRole('button', { name: 'imageViewer.saveAs' })).not.toBeNull()
  })

  it('switches the displayed image when a rail row is clicked', async () => {
    renderViewer()

    fireEvent.click(railItem('b.png'))

    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )
    expect(screen.getByTestId('image-position').textContent).toBe('02 / 03')
    await loadMainImage()
    await waitFor(() =>
      expect(imageApi.setActive).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({ name: 'b.png' }),
      ),
    )
  })

  it('navigates previous and next with boundary disabling', async () => {
    renderViewer()

    const previous = screen.getByRole('button', { name: 'imageViewer.previous' })
    const next = screen.getByRole('button', { name: 'imageViewer.next' })
    expect(isDisabled(previous)).toBe(true)
    expect(isDisabled(next)).toBe(false)

    fireEvent.click(next)
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )
    fireEvent.click(next)
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/c.png')),
    )
    expect(isDisabled(screen.getByRole('button', { name: 'imageViewer.next' }))).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.previous' }))
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )
  })

  it('enables save only after the image is fully loaded and cached', async () => {
    vi.mocked(imageApi.setActive).mockResolvedValue({ cached: true })
    renderViewer()

    await loadMainImage(1200, 800)
    const save = screen.getByRole('button', { name: 'imageViewer.saveAs' })
    await waitFor(() => expect(isDisabled(save)).toBe(false))

    fireEvent.click(save)
    await waitFor(() => expect(imageApi.saveAs).toHaveBeenCalledWith('s1', FILE_A))
    await waitFor(() =>
      expect(addToast).toHaveBeenCalledWith({
        type: 'success',
        message: 'imageViewer.savedAs',
      }),
    )
  })

  it('keeps save disabled when the cache is unavailable or the save was canceled', async () => {
    vi.mocked(imageApi.setActive).mockResolvedValue({ cached: false })
    renderViewer()
    await loadMainImage()
    await waitFor(() => expect(imageApi.setActive).toHaveBeenCalled())
    expect(isDisabled(screen.getByRole('button', { name: 'imageViewer.saveAs' }))).toBe(true)

    vi.mocked(imageApi.setActive).mockResolvedValue({ cached: true })
    vi.mocked(imageApi.saveAs).mockResolvedValue({ canceled: true })
    fireEvent.click(railItem('b.png'))
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )
    await loadMainImage()
    const save = screen.getByRole('button', { name: 'imageViewer.saveAs' })
    await waitFor(() => expect(isDisabled(save)).toBe(false))
    fireEvent.click(save)
    await waitFor(() => expect(imageApi.saveAs).toHaveBeenCalledTimes(1))
    expect(addToast).not.toHaveBeenCalled()
  })

  it('shows a translated error toast when save fails', async () => {
    vi.mocked(imageApi.saveAs).mockRejectedValue({ code: 'SAVE_ERROR', message: 'disk full' })
    renderViewer()
    await loadMainImage()
    const save = screen.getByRole('button', { name: 'imageViewer.saveAs' })
    await waitFor(() => expect(isDisabled(save)).toBe(false))
    fireEvent.click(save)

    await waitFor(() =>
      expect(addToast).toHaveBeenCalledWith({ type: 'error', message: 'errors.SAVE_ERROR' }),
    )
  })

  it('shows an error state and retries with a fresh request url', async () => {
    renderViewer()
    const firstSrc = mainImage().getAttribute('src')
    fireEvent.error(mainImage())

    expect(screen.getByText('errors.IMAGE_LOAD_FAILED')).not.toBeNull()
    expect(isDisabled(screen.getByRole('button', { name: 'imageViewer.saveAs' }))).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.retry' }))
    await waitFor(() => {
      const src = mainImage().getAttribute('src') ?? ''
      expect(src).not.toBe(firstSrc)
      expect(src).toContain('r=1')
    })
    expect(screen.getByText('imageViewer.loading')).not.toBeNull()
  })

  it('handles keyboard shortcuts, wheel zoom, rotation and close', async () => {
    const { onClose } = renderViewer()
    await loadMainImage()

    const percentage = () => screen.getByTestId('zoom-percentage').textContent
    expect(percentage()).toBe('100%')

    fireEvent.keyDown(mainImage(), { key: '+' })
    await waitFor(() => expect(percentage()).toBe('125%'))
    fireEvent.keyDown(mainImage(), { key: '0' })
    await waitFor(() => expect(percentage()).toBe('100%'))
    fireEvent.keyDown(mainImage(), { key: '1' })
    await waitFor(() => expect(percentage()).toBe('100%'))
    fireEvent.keyDown(mainImage(), { key: 'r' })
    await waitFor(() => expect(mainImage().style.transform).toContain('rotate(90deg)'))
    fireEvent.keyDown(mainImage(), { key: 'R' })
    await waitFor(() => expect(mainImage().style.transform).toContain('rotate(0deg)'))

    fireEvent.wheel(screen.getByTestId('image-viewer-stage'), { deltaY: -120 })
    await waitFor(() => expect(percentage()).not.toBe('100%'))

    fireEvent.keyDown(mainImage(), { key: 'ArrowRight' })
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )

    await loadMainImage()
    const save = screen.getByRole('button', { name: 'imageViewer.saveAs' })
    await waitFor(() => expect(isDisabled(save)).toBe(false))
    fireEvent.keyDown(mainImage(), { key: 's', ctrlKey: true })
    await waitFor(() =>
      expect(imageApi.saveAs).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({ name: 'b.png' }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('renders rail thumbnails after StrictMode replays effects', async () => {
    const thumbnailService = new ThumbnailService({
      getThumbnail: () => Promise.resolve(null),
      putThumbnail: () => Promise.resolve(),
      sourceUrl: (sessionId, file) => imageApi.sourceUrl(sessionId, file),
      generate: () =>
        Promise.resolve(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' })),
      fetchBlob: () => Promise.resolve(new Blob([new Uint8Array([1, 2, 3])])),
      encodeDataUrl: (bytes) => `data:image/webp;base64,${Array.from(bytes).join('.')}`,
      concurrency: 2,
    })

    render(
      <StrictMode>
        <ImageViewer
          sessionId="s1"
          files={FILES}
          initialPath="/photos/a.png"
          onClose={vi.fn()}
          thumbnailService={thumbnailService}
        />
      </StrictMode>,
    )

    await waitFor(
      () => {
        const sidebar = screen.getByTestId('image-sidebar')
        expect(sidebar.querySelectorAll('img')).toHaveLength(3)
      },
      { timeout: 2000 },
    )
  })

  it('hides and restores the sidebar from the top-right toggle', () => {
    renderViewer()

    expect(screen.getByTestId('image-sidebar')).not.toBeNull()
    expect(screen.getByRole('separator')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.hideSidebar' }))
    expect(screen.queryByTestId('image-sidebar')).toBeNull()
    expect(screen.queryByRole('separator')).toBeNull()
    expect(screen.getByRole('button', { name: 'imageViewer.showSidebar' })).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showSidebar' }))
    expect(screen.getByTestId('image-sidebar')).not.toBeNull()
    expect(screen.getByTestId('image-position').textContent).toBe('01 / 03')
  })

  it('moves the floating dialog from the header but not from the stage', () => {
    renderViewer()
    const dialog = screen.getByRole('dialog')
    const container = screen.getByTestId('floating-dialog-container')
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      x: 312,
      y: 234,
      left: 312,
      top: 234,
      right: 712,
      bottom: 534,
      width: 400,
      height: 300,
      toJSON: () => ({}),
    })

    const title = screen.getByRole('heading', { name: 'a.png' })
    fireEvent.pointerDown(title, { button: 0, pointerId: 11, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(document, { pointerId: 11, clientX: 160, clientY: 140 })
    expect(container.style.left).toBe('372px')
    expect(container.style.top).toBe('274px')
    fireEvent.pointerUp(document, { pointerId: 11 })

    const stage = screen.getByTestId('image-viewer-stage')
    fireEvent.pointerDown(stage, { button: 0, pointerId: 12, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(document, { pointerId: 12, clientX: 300, clientY: 300 })
    expect(container.style.left).toBe('372px')
    expect(container.style.top).toBe('274px')
    fireEvent.pointerUp(document, { pointerId: 12 })
  })

  it('keeps the info sidebar but hides navigation when only one image exists', () => {
    renderViewer({ files: [FILE_A], initialPath: '/photos/a.png' })

    expect(screen.getByTestId('image-sidebar')).not.toBeNull()
    expect(screen.getByTestId('image-position').textContent).toBe('01 / 01')
    expect(screen.queryByRole('button', { name: 'imageViewer.previous' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'imageViewer.next' })).toBeNull()
  })

  it('shows decoded dimensions, aspect ratio and megapixels in the info panel', async () => {
    renderViewer()
    await loadMainImage(1920, 1080)

    expect(screen.getByText('1920 × 1080')).not.toBeNull()
    expect(screen.getByText('16:9')).not.toBeNull()
    expect(screen.getByText('2.1 MP')).not.toBeNull()
  })

  it('deletes the current image after confirmation and moves to the next image', async () => {
    const onDeleteImage = vi.fn(() => Promise.resolve(true))
    renderViewer({ onDeleteImage })

    const dock = screen.getByTestId('image-viewer-dock')
    fireEvent.click(within(dock).getByRole('button', { name: 'common.action.delete' }))
    const confirm = await screen.findByTestId('confirm-delete-image')
    fireEvent.click(confirm)

    await waitFor(() => expect(onDeleteImage).toHaveBeenCalledWith(FILE_A))
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )
    expect(screen.getByTestId('image-position').textContent).toBe('01 / 02')
  })

  it('keeps the image when deletion fails', async () => {
    const onDeleteImage = vi.fn(() => Promise.resolve(false))
    const { onClose } = renderViewer({ onDeleteImage })

    fireEvent.click(screen.getByRole('button', { name: 'common.action.delete' }))
    fireEvent.click(await screen.findByTestId('confirm-delete-image'))

    await waitFor(() => expect(onDeleteImage).toHaveBeenCalledTimes(1))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('image-position').textContent).toBe('01 / 03')
    expect(mainImage()).not.toBeNull()
  })

  it('closes the viewer after deleting the only image', async () => {
    const onDeleteImage = vi.fn(() => Promise.resolve(true))
    const { onClose } = renderViewer({
      files: [FILE_A],
      initialPath: '/photos/a.png',
      onDeleteImage,
    })

    fireEvent.click(screen.getByRole('button', { name: 'common.action.delete' }))
    fireEvent.click(await screen.findByTestId('confirm-delete-image'))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})
