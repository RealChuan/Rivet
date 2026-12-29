import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { imageApi, type imageApi as ImageApiType } from '../../../api/image.js'
import { useUiStore } from '../../../stores/index.js'
import { ThumbnailService, type ThumbnailServiceOptions } from '../../../utils/thumbnail-service.js'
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

function createTestThumbnailService(
  overrides: Partial<ThumbnailServiceOptions> = {},
): ThumbnailService {
  return new ThumbnailService({
    getThumbnail: () => new Promise<Uint8Array | null>(() => undefined),
    putThumbnail: () => Promise.resolve(),
    sourceUrl: (sessionId, file) => imageApi.sourceUrl(sessionId, file),
    generate: () => Promise.resolve(new Blob([new Uint8Array([1])], { type: 'image/webp' })),
    fetchBlob: () => Promise.resolve(new Blob([new Uint8Array([1])])),
    encodeDataUrl: () => 'data:thumb',
    ...overrides,
  })
}

function createReadyThumbnailService(
  getThumbnail: ThumbnailServiceOptions['getThumbnail'] = () => Promise.resolve(null),
): ThumbnailService {
  return createTestThumbnailService({
    getThumbnail,
    generate: () => Promise.resolve(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' })),
    fetchBlob: () => Promise.resolve(new Blob([new Uint8Array([1, 2, 3])])),
    encodeDataUrl: (bytes) => `data:image/webp;base64,${Array.from(bytes).join('.')}`,
    concurrency: 2,
  })
}

const addToast = vi.fn()

function renderViewer(
  options: {
    files?: FileInfo[]
    initialPath?: string
    onDeleteImage?: (file: FileInfo) => Promise<boolean>
    thumbnailService?: ThumbnailService
  } = {},
) {
  const files = options.files ?? FILES
  const onClose = vi.fn()
  const thumbnailService = options.thumbnailService ?? createTestThumbnailService()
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

async function flushEffects(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

async function loadMainImage(width = 1200, height = 800): Promise<void> {
  const img = mainImage()
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true })
  fireEvent.load(img)
  await waitFor(() => expect(img.style.opacity).toBe('1'))
}

function galleryTiles(): HTMLElement[] {
  return screen.getAllByTestId('image-gallery-item')
}

function filmstripItem(name: string): HTMLElement {
  return within(screen.getByTestId('image-filmstrip')).getByRole('button', { name })
}

beforeEach(() => {
  addToast.mockReset()
  useUiStore.setState({ addToast })
  vi.mocked(imageApi.setActive).mockResolvedValue({ cached: true })
  vi.mocked(imageApi.saveAs).mockResolvedValue({ canceled: false, filePath: '/tmp/saved.png' })
})

describe('ImageViewer', () => {
  it('renders a full-window single view without sidebar, filmstrip or info drawer by default', async () => {
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(
      () => new Promise<Uint8Array | null>(() => undefined),
    )
    renderViewer({ thumbnailService: createTestThumbnailService({ getThumbnail }) })

    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('data-layout')).toBe('viewer')
    expect(dialog.className).toContain('fixed')
    expect(dialog.className).toContain('bottom-0')
    expect(dialog.style.top).not.toBe('')
    expect(screen.queryByTestId('dialog-resize-handle')).toBeNull()
    expect(screen.queryByTestId('image-sidebar')).toBeNull()
    expect(screen.queryByTestId('image-filmstrip')).toBeNull()
    expect(screen.queryByTestId('image-info-drawer')).toBeNull()
    expect(screen.queryByTestId('image-gallery')).toBeNull()
    expect(screen.getByTestId('image-viewer-topbar')).not.toBeNull()
    expect(screen.getByTestId('image-position').textContent).toBe('01 / 03')
    expect(screen.getAllByText('a.png').length).toBeGreaterThan(0)
    expect(screen.getByText('imageViewer.loading')).not.toBeNull()
    expect(isDisabled(screen.getByRole('button', { name: 'imageViewer.saveAs' }))).toBe(true)
    expect(screen.getByRole('button', { name: 'imageViewer.info.toggle' })).not.toBeNull()
    expect(
      screen.getByRole('button', { name: 'imageViewer.singleView' }).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(screen.getByRole('button', { name: 'imageViewer.galleryView' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' })).not.toBeNull()

    const dock = screen.getByTestId('image-viewer-dock')
    expect(dock.className).toContain('w-max')
    expect(dock.querySelector('.flex-nowrap')).not.toBeNull()
    expect(within(dock).getByRole('button', { name: 'imageViewer.saveAs' })).not.toBeNull()

    await flushEffects()
    expect(getThumbnail).not.toHaveBeenCalled()
  })

  it('opens the filmstrip on demand and switches images from it', async () => {
    renderViewer()

    expect(screen.queryByTestId('image-filmstrip')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' }))
    const strip = screen.getByTestId('image-filmstrip')
    expect(within(strip).getAllByTestId('image-filmstrip-item')).toHaveLength(3)
    expect(filmstripItem('a.png').getAttribute('aria-current')).toBe('true')
    expect(within(filmstripItem('b.png')).getByTestId('image-filmstrip-number').textContent).toBe(
      '02',
    )

    fireEvent.click(filmstripItem('b.png'))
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
    expect(filmstripItem('b.png').getAttribute('aria-current')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.hideFilmstrip' }))
    expect(screen.queryByTestId('image-filmstrip')).toBeNull()
    expect(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' })).not.toBeNull()
  })

  it('renders filmstrip thumbnails after StrictMode replays effects', async () => {
    render(
      <StrictMode>
        <ImageViewer
          sessionId="s1"
          files={FILES}
          initialPath="/photos/a.png"
          onClose={vi.fn()}
          thumbnailService={createReadyThumbnailService()}
        />
      </StrictMode>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' }))
    await waitFor(
      () => {
        const strip = screen.getByTestId('image-filmstrip')
        expect(strip.querySelectorAll('img')).toHaveLength(3)
        expect(within(strip).queryByTestId('thumbnail-loading')).toBeNull()
        expect(within(strip).queryByTestId('thumbnail-failed')).toBeNull()
      },
      { timeout: 2000 },
    )
  })

  it('shows distinct loading and failed indicators for thumbnails', async () => {
    const service = createTestThumbnailService({
      getThumbnail: () => Promise.resolve(null),
      fetchBlob: () => Promise.reject(new Error('offline')),
    })
    renderViewer({ thumbnailService: service })

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' }))
    const strip = screen.getByTestId('image-filmstrip')
    expect(within(strip).getAllByTestId('thumbnail-loading')).toHaveLength(3)
    await waitFor(() => expect(within(strip).getAllByTestId('thumbnail-failed')).toHaveLength(3))
    expect(within(strip).queryByTestId('thumbnail-loading')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.galleryView' }))
    const gallery = screen.getByTestId('image-gallery')
    await waitFor(() => expect(within(gallery).getAllByTestId('thumbnail-failed')).toHaveLength(3))
  })

  it('scrolls the filmstrip horizontally with the vertical mouse wheel', () => {
    renderViewer()
    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' }))
    const strip = screen.getByTestId('image-filmstrip')
    Object.defineProperty(strip, 'scrollWidth', { value: 1000, configurable: true })
    Object.defineProperty(strip, 'clientWidth', { value: 300, configurable: true })

    fireEvent.wheel(strip, { deltaY: 120 })
    expect(strip.scrollLeft).toBe(120)
    fireEvent.wheel(strip, { deltaY: 1000 })
    expect(strip.scrollLeft).toBe(700)
  })

  it('only mounts and requests thumbnails for the visible filmstrip window', async () => {
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(
      () => new Promise<Uint8Array | null>(() => undefined),
    )
    const manyFiles = Array.from({ length: 120 }, (_, index) =>
      imageFile(`photo-${String(index).padStart(3, '0')}.png`, index + 1),
    )
    renderViewer({
      files: manyFiles,
      thumbnailService: createTestThumbnailService({ getThumbnail }),
    })

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' }))
    const strip = screen.getByTestId('image-filmstrip')
    const rendered = within(strip).getAllByTestId('image-filmstrip-item')
    expect(rendered.length).toBeGreaterThan(0)
    expect(rendered.length).toBeLessThan(manyFiles.length / 2)
    expect(within(strip).queryByRole('button', { name: 'photo-080.png' })).toBeNull()
    await flushEffects()
    expect(getThumbnail.mock.calls.length).toBeLessThanOrEqual(2)

    strip.scrollLeft = 80 * 104
    fireEvent.scroll(strip)
    await waitFor(() =>
      expect(within(strip).getByRole('button', { name: 'photo-080.png' })).not.toBeNull(),
    )
    expect(within(strip).queryByRole('button', { name: 'photo-000.png' })).toBeNull()
  })

  it('re-measures the stage after returning from the contact sheet', async () => {
    let stageRect = { width: 800, height: 600 }
    const makeRect = (width: number, height: number): DOMRect => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON: () => ({}),
    })
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement): DOMRect {
        const testId = this.dataset.testid
        if (testId === 'image-viewer-stage') return makeRect(stageRect.width, stageRect.height)
        if (testId === 'image-gallery') return makeRect(1000, 700)
        return makeRect(0, 0)
      })

    try {
      renderViewer()
      fireEvent.click(screen.getByRole('button', { name: 'imageViewer.galleryView' }))
      stageRect = { width: 1000, height: 700 }
      const firstTile = galleryTiles()[0]
      if (!firstTile) throw new Error('expected a first gallery tile')
      fireEvent.click(firstTile)
      await loadMainImage(1200, 800)

      const image = mainImage()
      await waitFor(() => expect(image.style.width).toBe('968px'))
      expect(image.style.height).toBe('645px')
      expect(image.style.transform).toContain('translate(16px, 28px)')
    } finally {
      rectSpy.mockRestore()
    }
  })

  it('drags the dock within the stage area but not from its buttons', () => {
    renderViewer()
    const dock = screen.getByTestId('image-viewer-dock')
    const parent = dock.parentElement
    const handle = screen.getByTestId('image-viewer-dock-handle')
    if (!parent) throw new Error('expected dock to sit inside the stage area')
    const makeRect = (left: number, top: number, width: number, height: number): DOMRect => ({
      x: left,
      y: top,
      top,
      left,
      right: left + width,
      bottom: top + height,
      width,
      height,
      toJSON: () => ({}),
    })
    vi.spyOn(parent, 'getBoundingClientRect').mockReturnValue(makeRect(0, 0, 800, 600))
    vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(makeRect(300, 500, 360, 48))

    fireEvent.pointerDown(handle, { button: 0, pointerId: 9, clientX: 320, clientY: 510 })
    fireEvent.pointerMove(handle, { pointerId: 9, clientX: 360, clientY: 470 })
    fireEvent.pointerUp(handle, { pointerId: 9 })
    expect(dock.style.left).toBe('340px')
    expect(dock.style.top).toBe('460px')
    expect(dock.className).not.toContain('bottom-4')

    const save = screen.getByRole('button', { name: 'imageViewer.saveAs' })
    fireEvent.pointerDown(save, { button: 0, pointerId: 10, clientX: 500, clientY: 500 })
    fireEvent.pointerMove(handle, { pointerId: 10, clientX: 100, clientY: 100 })
    expect(dock.style.left).toBe('340px')
    expect(dock.style.top).toBe('460px')
  })

  it('does not start a dock drag from icons inside its buttons', () => {
    renderViewer()
    const dock = screen.getByTestId('image-viewer-dock')
    const parent = dock.parentElement
    if (!parent) throw new Error('expected dock to sit inside the stage area')
    const makeRect = (left: number, top: number, width: number, height: number): DOMRect => ({
      x: left,
      y: top,
      top,
      left,
      right: left + width,
      bottom: top + height,
      width,
      height,
      toJSON: () => ({}),
    })
    vi.spyOn(parent, 'getBoundingClientRect').mockReturnValue(makeRect(0, 0, 800, 600))
    vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(makeRect(300, 500, 360, 48))

    const filmstripButton = screen.getByRole('button', { name: 'imageViewer.showFilmstrip' })
    const icon = filmstripButton.querySelector('svg')
    if (!icon) throw new Error('expected the filmstrip button to contain an icon')

    fireEvent.pointerDown(icon, { button: 0, pointerId: 11, clientX: 320, clientY: 510 })
    fireEvent.pointerMove(icon, { pointerId: 11, clientX: 360, clientY: 470 })
    fireEvent.pointerUp(icon, { pointerId: 11 })

    expect(dock.style.left).toBe('')
    expect(dock.style.top).toBe('')
    expect(dock.className).toContain('bottom-4')

    fireEvent.click(filmstripButton)
    expect(screen.getByTestId('image-filmstrip')).not.toBeNull()
  })

  it('keeps outside window controls interactive while the viewer is open', () => {
    const onTitlebarClick = vi.fn()
    render(
      <>
        <button type="button" onClick={onTitlebarClick}>
          window-control
        </button>
        <ImageViewer
          sessionId="s1"
          files={FILES}
          initialPath="/photos/a.png"
          onClose={vi.fn()}
          thumbnailService={createTestThumbnailService()}
        />
      </>,
    )

    expect(document.body.style.pointerEvents).not.toBe('none')
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).not.toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'window-control' }))
    expect(onTitlebarClick).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('image-viewer')).not.toBeNull()
  })

  it('requests thumbnails only once a thumbnail surface becomes visible', async () => {
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(() => Promise.resolve(null))
    renderViewer({ thumbnailService: createReadyThumbnailService(getThumbnail) })

    await flushEffects()
    expect(getThumbnail).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.galleryView' }))
    await waitFor(() => expect(getThumbnail).toHaveBeenCalledTimes(3))
  })

  it('toggles the info drawer, keeps it in sync while navigating and closes it with I', async () => {
    renderViewer()

    expect(screen.queryByTestId('image-info-drawer')).toBeNull()
    const infoButton = screen.getByRole('button', { name: 'imageViewer.info.toggle' })
    fireEvent.click(infoButton)
    const drawer = screen.getByTestId('image-info-drawer')
    expect(within(drawer).getByText('imageViewer.info.title')).not.toBeNull()
    expect(within(drawer).getByText('PNG')).not.toBeNull()
    expect(infoButton.getAttribute('aria-pressed')).toBe('true')

    await loadMainImage(1920, 1080)
    await waitFor(() => expect(within(drawer).getByText('1920 × 1080')).not.toBeNull())
    expect(within(drawer).getByText('16:9')).not.toBeNull()
    expect(within(drawer).getByText('2.1 MP')).not.toBeNull()

    fireEvent.keyDown(mainImage(), { key: 'ArrowRight' })
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )
    expect(screen.getByTestId('image-info-drawer')).not.toBeNull()
    expect(screen.getAllByText('b.png').length).toBeGreaterThan(0)
    await waitFor(() =>
      expect(within(screen.getByTestId('image-info-drawer')).queryByText('1920 × 1080')).toBeNull(),
    )

    fireEvent.keyDown(mainImage(), { key: 'i' })
    expect(screen.queryByTestId('image-info-drawer')).toBeNull()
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
    fireEvent.keyDown(mainImage(), { key: 'ArrowRight' })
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

  it('opens the contact sheet and opens the clicked photo back in single view', async () => {
    renderViewer()

    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.galleryView' }))
    expect(screen.getByTestId('image-gallery')).not.toBeNull()
    expect(screen.queryByTestId('image-viewer-stage')).toBeNull()
    expect(screen.queryByTestId('image-viewer-dock')).toBeNull()
    expect(screen.queryByTestId('image-filmstrip')).toBeNull()
    expect(screen.queryByRole('button', { name: 'imageViewer.info.toggle' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'imageViewer.galleryView' }).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(screen.getByTestId('image-viewer-title').textContent).toBe('imageViewer.listTitle')
    expect(screen.getByTestId('image-gallery-count').textContent).toBe('3')

    const tiles = galleryTiles()
    expect(tiles).toHaveLength(3)
    expect(tiles[0]?.getAttribute('aria-selected')).toBe('true')
    expect(tiles[1]?.getAttribute('aria-selected')).toBe('false')
    const third = tiles[2]
    if (!third) throw new Error('expected a third gallery tile')
    expect(within(third).getByTestId('image-gallery-number').textContent).toBe('03')
    expect(third.textContent).toContain('c.png')
    fireEvent.click(third)

    expect(screen.queryByTestId('image-gallery')).toBeNull()
    expect(screen.getByTestId('image-viewer-stage')).not.toBeNull()
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/c.png')),
    )
    expect(screen.getByTestId('image-position').textContent).toBe('03 / 03')
  })

  it('moves gallery selection with arrow keys, opens with Enter and layers Escape', async () => {
    const { onClose } = renderViewer()

    fireEvent.keyDown(mainImage(), { key: 'g' })
    const gallery = screen.getByTestId('image-gallery')
    fireEvent.keyDown(gallery, { key: 'ArrowRight' })
    await waitFor(() => expect(galleryTiles()[1]?.getAttribute('aria-selected')).toBe('true'))
    expect(screen.getByTestId('image-viewer-title').textContent).toBe('imageViewer.listTitle')

    fireEvent.keyDown(gallery, { key: 'Enter' })
    expect(screen.queryByTestId('image-gallery')).toBeNull()
    await waitFor(() =>
      expect(mainImage().getAttribute('src')).toContain(encodeURIComponent('/photos/b.png')),
    )
    expect(screen.getByTestId('image-position').textContent).toBe('02 / 03')

    fireEvent.keyDown(mainImage(), { key: 'i' })
    fireEvent.keyDown(mainImage(), { key: 'f' })
    expect(screen.getByTestId('image-info-drawer')).not.toBeNull()
    expect(screen.getByTestId('image-filmstrip')).not.toBeNull()

    fireEvent.keyDown(mainImage(), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('image-info-drawer')).toBeNull())
    expect(screen.getByTestId('image-filmstrip')).not.toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.keyDown(mainImage(), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('image-filmstrip')).toBeNull())
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.keyDown(mainImage(), { key: 'g' })
    expect(screen.getByTestId('image-gallery')).not.toBeNull()
    fireEvent.keyDown(screen.getByTestId('image-gallery'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('image-gallery')).toBeNull())
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.keyDown(mainImage(), { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('fits images larger than the stage by default and switches between fit and actual size', async () => {
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement): DOMRect {
        const width = this.dataset.testid === 'image-viewer-stage' ? 800 : 0
        const height = this.dataset.testid === 'image-viewer-stage' ? 600 : 0
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: height,
          width,
          height,
          toJSON: () => ({}),
        }
      })

    try {
      renderViewer()
      await loadMainImage(1600, 1200)
      expect(screen.getByTestId('zoom-percentage').textContent).toBe('47%')

      fireEvent.click(screen.getByRole('button', { name: 'imageViewer.actualSize' }))
      await waitFor(() => expect(screen.getByTestId('zoom-percentage').textContent).toBe('100%'))
      expect(
        screen.getByRole('button', { name: 'imageViewer.actualSize' }).getAttribute('aria-pressed'),
      ).toBe('true')

      fireEvent.click(screen.getByRole('button', { name: 'imageViewer.fitToWindow' }))
      await waitFor(() => expect(screen.getByTestId('zoom-percentage').textContent).toBe('47%'))
      expect(
        screen
          .getByRole('button', { name: 'imageViewer.fitToWindow' })
          .getAttribute('aria-pressed'),
      ).toBe('true')
    } finally {
      rectSpy.mockRestore()
    }
  })

  it('keeps small images at original size by default and does not cap zoom levels', async () => {
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement): DOMRect {
        const width = this.dataset.testid === 'image-viewer-stage' ? 800 : 0
        const height = this.dataset.testid === 'image-viewer-stage' ? 600 : 0
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: height,
          width,
          height,
          toJSON: () => ({}),
        }
      })

    try {
      renderViewer()
      await loadMainImage(100, 100)
      expect(screen.getByTestId('zoom-percentage').textContent).toBe('100%')
      const fitButton = screen.getByRole('button', { name: 'imageViewer.fitToWindow' })
      const actualButton = screen.getByRole('button', { name: 'imageViewer.actualSize' })
      expect(actualButton.getAttribute('aria-pressed')).toBe('true')
      expect(fitButton.getAttribute('aria-pressed')).toBe('false')

      // 主动点“适应窗口”时，小图同样按比例放大铺满可用区域。
      fireEvent.click(fitButton)
      await waitFor(() => expect(screen.getByTestId('zoom-percentage').textContent).toBe('568%'))
      expect(fitButton.getAttribute('aria-pressed')).toBe('true')
      expect(actualButton.getAttribute('aria-pressed')).toBe('false')

      fireEvent.click(actualButton)
      await waitFor(() => expect(screen.getByTestId('zoom-percentage').textContent).toBe('100%'))

      const stage = screen.getByTestId('image-viewer-stage')
      fireEvent.wheel(stage, { deltaY: -2000 })
      await waitFor(() => {
        const percentage = Number(
          (screen.getByTestId('zoom-percentage').textContent ?? '0').replace('%', ''),
        )
        expect(percentage).toBeGreaterThan(800)
      })
      const zoomIn = screen.getByRole('button', { name: 'imageViewer.zoomIn' })
      expect(isDisabled(zoomIn)).toBe(false)

      fireEvent.wheel(stage, { deltaY: 8000 })
      await waitFor(() => expect(screen.getByTestId('zoom-percentage').textContent).toBe('1%'))
      expect(isDisabled(screen.getByRole('button', { name: 'imageViewer.zoomOut' }))).toBe(true)
      expect(isDisabled(zoomIn)).toBe(false)
    } finally {
      rectSpy.mockRestore()
    }
  })

  it('keeps the default scale when a gallery double-click opens single view', async () => {
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement): DOMRect {
        const width = this.dataset.testid === 'image-viewer-stage' ? 800 : 0
        const height = this.dataset.testid === 'image-viewer-stage' ? 600 : 0
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: height,
          width,
          height,
          toJSON: () => ({}),
        }
      })

    try {
      renderViewer()
      await loadMainImage(100, 100)
      const percentage = () => screen.getByTestId('zoom-percentage').textContent
      expect(percentage()).toBe('100%')

      fireEvent.click(screen.getByRole('button', { name: 'imageViewer.galleryView' }))
      const firstTile = galleryTiles()[0]
      if (!firstTile) throw new Error('expected a first gallery tile')
      fireEvent.click(firstTile)
      await waitFor(() => expect(screen.queryByTestId('image-gallery')).toBeNull())
      await loadMainImage(100, 100)
      expect(percentage()).toBe('100%')

      // 双击的第二次点击落在刚挂载的单图舞台上，只有这一次 pointerdown 属于舞台。
      fireEvent.pointerDown(mainImage(), { button: 0, pointerId: 1 })
      fireEvent.click(mainImage(), { detail: 2 })
      fireEvent.doubleClick(mainImage())
      await waitFor(() => expect(percentage()).toBe('100%'))
      expect(
        screen.getByRole('button', { name: 'imageViewer.actualSize' }).getAttribute('aria-pressed'),
      ).toBe('true')

      fireEvent.pointerDown(mainImage(), { button: 0, pointerId: 2 })
      fireEvent.pointerDown(mainImage(), { button: 0, pointerId: 3 })
      fireEvent.doubleClick(mainImage())
      await waitFor(() => expect(percentage()).toBe('568%'))
    } finally {
      rectSpy.mockRestore()
    }
  })

  it('reuses in-memory thumbnails after the viewer closes and reopens', async () => {
    const getThumbnail = vi.fn<ThumbnailServiceOptions['getThumbnail']>(() => Promise.resolve(null))
    const service = createReadyThumbnailService(getThumbnail)
    const first = renderViewer({ thumbnailService: service })
    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' }))
    await waitFor(() =>
      expect(screen.getByTestId('image-filmstrip').querySelectorAll('img')).toHaveLength(3),
    )
    expect(getThumbnail).toHaveBeenCalledTimes(3)

    first.unmount()
    renderViewer({ thumbnailService: service })
    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.showFilmstrip' }))
    const strip = screen.getByTestId('image-filmstrip')
    expect(strip.querySelectorAll('img')).toHaveLength(3)
    await flushEffects()
    expect(getThumbnail).toHaveBeenCalledTimes(3)
  })

  it('lets the zoom percentage be edited directly with commit, blur and cancel', async () => {
    renderViewer()
    await loadMainImage()

    const zoomButton = () => screen.getByTestId('zoom-percentage')
    fireEvent.click(zoomButton())
    const input = screen.getByTestId<HTMLInputElement>('zoom-input')
    expect(input.value).toBe('100')

    fireEvent.change(input, { target: { value: '250' } })
    fireEvent.keyDown(input, { key: 'r' })
    expect(mainImage().style.transform).toContain('rotate(0deg)')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(zoomButton().textContent).toBe('250%'))
    expect(screen.queryByTestId('zoom-input')).toBeNull()

    fireEvent.click(zoomButton())
    const cancelInput = screen.getByTestId<HTMLInputElement>('zoom-input')
    fireEvent.change(cancelInput, { target: { value: '50' } })
    fireEvent.keyDown(cancelInput, { key: 'Escape' })
    expect(screen.queryByTestId('zoom-input')).toBeNull()
    expect(zoomButton().textContent).toBe('250%')

    fireEvent.click(zoomButton())
    const blurInput = screen.getByTestId<HTMLInputElement>('zoom-input')
    fireEvent.change(blurInput, { target: { value: '0.2' } })
    fireEvent.blur(blurInput)
    await waitFor(() => expect(zoomButton().textContent).toBe('1%'))
  })

  it('hides navigation and view switching when only one image exists', () => {
    renderViewer({ files: [FILE_A], initialPath: '/photos/a.png' })

    expect(screen.getByTestId('image-position').textContent).toBe('01 / 01')
    expect(screen.queryByRole('button', { name: 'imageViewer.previous' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'imageViewer.next' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'imageViewer.showFilmstrip' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'imageViewer.galleryView' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'imageViewer.singleView' })).toBeNull()
    expect(screen.getByRole('button', { name: 'imageViewer.info.toggle' })).not.toBeNull()

    fireEvent.keyDown(mainImage(), { key: 'g' })
    expect(screen.queryByTestId('image-gallery')).toBeNull()
    fireEvent.keyDown(mainImage(), { key: 'f' })
    expect(screen.queryByTestId('image-filmstrip')).toBeNull()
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
