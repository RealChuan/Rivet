import type React from 'react'
import { Dialog } from 'radix-ui'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import {
  IMAGE_VIEW_MIN_SCALE,
  IMAGE_VIEW_ZOOM_EPSILON,
  IMAGE_VIEW_ZOOM_STEP,
} from '@shared/constants/image.js'
import { imageMimeTypeOf } from '@shared/utils/index.js'
import { getWindowChrome } from '../../../api/env.js'
import { imageApi } from '../../../api/image.js'
import { ConfirmationDialog } from '../../../components/common/ConfirmationDialog.js'
import { titlebarPadding } from '../../../layout/titlebar-padding.js'
import {
  getSharedThumbnailService,
  type ThumbnailService,
} from '../../../utils/thumbnail-service.js'
import { useElementSize } from '../hooks/use-element-size.js'
import { useImageDecoderInfo } from '../hooks/use-image-decoder-info.js'
import { useImageLoad } from '../hooks/use-image-load.js'
import { useSaveImage } from '../hooks/use-save-image.js'
import {
  INITIAL_VIEWPORT,
  clampScale,
  displayDimensions,
  effectiveScale,
  fitScale,
  panBy,
  percentageOf,
  rotateViewport,
  setActual,
  setFit,
  zoomAt,
  zoomBy,
  type ViewportPoint,
  type ViewportTransform,
} from '../utils/viewport.js'
import { ImageFilmstrip } from './ImageFilmstrip.js'
import { ImageGallery } from './ImageGallery.js'
import { ImageInfoPanel } from './ImageInfoPanel.js'
import { ImageViewerDock } from './ImageViewerDock.js'
import { ImageViewerStage } from './ImageViewerStage.js'
import { ImageViewerTopBar } from './ImageViewerTopBar.js'

interface ImageViewerProps {
  sessionId: string
  files: FileInfo[]
  initialPath: string
  onClose: () => void
  thumbnailService?: ThumbnailService
  onDeleteImage?: ((file: FileInfo) => Promise<boolean>) | undefined
}

interface ImageViewerContentProps extends ImageViewerProps {
  initialFile: FileInfo
  thumbnailService: ThumbnailService
}

type ImageViewerViewMode = 'single' | 'gallery'

const isEditableTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT')

const ImageViewerContent = ({
  sessionId,
  files,
  initialFile,
  onClose,
  thumbnailService,
  onDeleteImage,
}: ImageViewerContentProps) => {
  const { t } = useTranslation()
  const [activePath, setActivePath] = useState(initialFile.absolutePath)
  const [attempt, setAttempt] = useState(0)
  const [viewport, setViewport] = useState<ViewportTransform>(INITIAL_VIEWPORT)
  const [autoScalePending, setAutoScalePending] = useState(true)
  const [viewMode, setViewMode] = useState<ImageViewerViewMode>('single')
  const [infoOpen, setInfoOpen] = useState(false)
  const [filmstripOpen, setFilmstripOpen] = useState(false)
  const [cachedState, setCachedState] = useState<{ path: string; cached: boolean } | null>(null)
  const [deletedPaths, setDeletedPaths] = useState<ReadonlySet<string>>(() => new Set())
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)

  const visibleFiles = files.filter((file) => !deletedPaths.has(file.absolutePath))
  const foundIndex = visibleFiles.findIndex((file) => file.absolutePath === activePath)
  const activeIndex = foundIndex >= 0 ? foundIndex : 0
  const activeFile = visibleFiles[activeIndex] ?? initialFile
  const canSwitchView = visibleFiles.length > 1
  const titlebarOffset = titlebarPadding(getWindowChrome())
  const url = imageApi.sourceUrl(sessionId, activeFile, attempt)
  const load = useImageLoad(url)
  const stageSize = useElementSize(stageRef)
  const loaded = load.status === 'loaded'
  const decoderInfo = useImageDecoderInfo(url, imageMimeTypeOf(activeFile.name), loaded)

  const imageSize = { width: load.width, height: load.height }
  const fit = fitScale(stageSize, imageSize, viewport.rotation)
  const scale = effectiveScale(viewport, fit)
  const percentage = percentageOf(viewport, fit)
  const canSave = loaded && cachedState?.path === activeFile.absolutePath && cachedState.cached
  const canZoomIn = loaded
  const canZoomOut = loaded && scale > IMAGE_VIEW_MIN_SCALE + IMAGE_VIEW_ZOOM_EPSILON
  const display = displayDimensions(imageSize, viewport.rotation)
  const canPan =
    loaded &&
    viewport.zoom !== null &&
    (display.width * scale > stageSize.width || display.height * scale > stageSize.height)

  const { saving, save } = useSaveImage(sessionId, activeFile, canSave)

  useEffect(() => {
    if (load.status !== 'loaded') return
    let cancelled = false
    const file = activeFile
    void imageApi
      .setActive(sessionId, file)
      .then((result) => {
        if (!cancelled) setCachedState({ path: file.absolutePath, cached: result.cached })
      })
      .catch(() => {
        if (!cancelled) setCachedState({ path: file.absolutePath, cached: false })
      })
    return () => {
      cancelled = true
      void imageApi.setActive(sessionId, null).catch(() => undefined)
    }
  }, [sessionId, activeFile, load.status])

  // 焦点原本在胶片条内时关闭胶片条，焦点会落回 body；交还给舞台以保持方向键与快捷键可用。
  useEffect(() => {
    if (viewMode !== 'single' || filmstripOpen) return
    const active = document.activeElement
    if (active === null || active === document.body) {
      stageRef.current?.focus({ preventScroll: true })
    }
  }, [viewMode, filmstripOpen])

  const selectIndex = (index: number): void => {
    const target = visibleFiles[index]
    if (!target) return
    setActivePath(target.absolutePath)
    setAttempt(0)
    setViewport(INITIAL_VIEWPORT)
    setAutoScalePending(true)
  }

  const handleOpenFromGallery = (index: number): void => {
    selectIndex(index)
    setViewMode('single')
  }

  const returnToSingleView = (): void => {
    // 从相册回到单图时按当前图片尺寸重新进入默认视图（大于页面适应窗口，小于页面原始大小）。
    selectIndex(activeIndex)
    setViewMode('single')
  }

  const handleSelectView = (mode: ImageViewerViewMode): void => {
    if (mode === 'gallery' && !canSwitchView) return
    if (mode === 'single' && viewMode === 'gallery') {
      returnToSingleView()
      return
    }
    setViewMode(mode)
  }

  const handleZoomAt = (factor: number, anchor: ViewportPoint): void => {
    if (!loaded) return
    setViewport((previous) => zoomAt(previous, factor, anchor, fit, stageSize, imageSize))
  }

  const handleZoomBy = (factor: number): void => {
    if (!loaded) return
    setViewport((previous) => zoomBy(previous, factor, fit, stageSize, imageSize))
  }

  const handleFit = (): void => {
    setAutoScalePending(false)
    setViewport((previous) => setFit(previous))
  }
  const handleActual = (): void => {
    setAutoScalePending(false)
    setViewport((previous) => setActual(previous))
  }
  const handleZoomTo = (percentage: number): void => {
    if (!loaded) return
    setAutoScalePending(false)
    setViewport((previous) => {
      const base = effectiveScale(previous, fit)
      if (base <= 0) return previous
      const target = clampScale(percentage / 100)
      return zoomAt(previous, target / base, { x: 0, y: 0 }, fit, stageSize, imageSize)
    })
  }
  const handlePanBy = (deltaX: number, deltaY: number): void => {
    setViewport((previous) => panBy(previous, deltaX, deltaY, fit, stageSize, imageSize))
  }
  const handleRotate = (direction: 1 | -1): void => {
    if (!loaded) return
    setViewport((previous) => rotateViewport(previous, direction))
  }
  const handleToggleDoubleClick = (): void => {
    setViewport((previous) => (previous.zoom === null ? setActual(previous) : setFit(previous)))
  }
  const handleImageLoaded = (width: number, height: number): void => {
    if (!autoScalePending) return
    setAutoScalePending(false)
    // 进入单图或切换图片后的初始展示在适应窗口与原始大小中二选一：
    // 图片大于可用区域时适应窗口（zoom 保持 null，随舞台尺寸实时适配），否则按原始大小 100% 显示。
    if (fitScale(stageSize, { width, height }, viewport.rotation) >= 1) {
      setViewport((previous) =>
        previous.zoom === null ? { ...previous, zoom: 1, offsetX: 0, offsetY: 0 } : previous,
      )
    }
  }
  const handleRetry = (): void => setAttempt((previous) => previous + 1)

  const handleConfirmDelete = async (): Promise<void> => {
    if (!onDeleteImage || deleting) return
    setDeleting(true)
    try {
      const succeeded = await onDeleteImage(activeFile)
      if (!succeeded) return
      const nextFile = visibleFiles[activeIndex + 1] ?? visibleFiles[activeIndex - 1]
      setDeletedPaths((previous) => new Set(previous).add(activeFile.absolutePath))
      if (nextFile) {
        setActivePath(nextFile.absolutePath)
        setAttempt(0)
        setViewport(INITIAL_VIEWPORT)
        setAutoScalePending(true)
      } else {
        onClose()
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleEscape = (event: KeyboardEvent): void => {
    if (isEditableTarget(event.target)) {
      event.preventDefault()
      return
    }
    if (viewMode === 'gallery') {
      event.preventDefault()
      returnToSingleView()
      return
    }
    if (infoOpen) {
      event.preventDefault()
      setInfoOpen(false)
      return
    }
    if (filmstripOpen) {
      event.preventDefault()
      setFilmstripOpen(false)
    }
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented) return
    if (isEditableTarget(event.target)) return
    const key = event.key
    const lower = key.toLowerCase()

    if ((event.ctrlKey || event.metaKey) && lower === 's') {
      if (viewMode !== 'single') return
      event.preventDefault()
      void save()
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return

    if (key === 'ArrowLeft') {
      if (activeIndex > 0) {
        event.preventDefault()
        selectIndex(activeIndex - 1)
      }
      return
    }
    if (key === 'ArrowRight') {
      if (activeIndex < visibleFiles.length - 1) {
        event.preventDefault()
        selectIndex(activeIndex + 1)
      }
      return
    }

    if (viewMode === 'gallery') {
      if (key === 'Enter') {
        const target = event.target
        if (target instanceof HTMLElement && target.closest('[data-testid="image-gallery-item"]')) {
          return
        }
        event.preventDefault()
        returnToSingleView()
        return
      }
      if (lower === 'g') {
        event.preventDefault()
        returnToSingleView()
      }
      return
    }

    if (lower === 'g') {
      if (canSwitchView) {
        event.preventDefault()
        setViewMode('gallery')
      }
      return
    }
    if (lower === 'i') {
      event.preventDefault()
      setInfoOpen((open) => !open)
      return
    }
    if (lower === 'f') {
      if (canSwitchView) {
        event.preventDefault()
        setFilmstripOpen((open) => !open)
      }
      return
    }
    if (key === '+' || key === '=') {
      event.preventDefault()
      handleZoomBy(IMAGE_VIEW_ZOOM_STEP)
      return
    }
    if (key === '-' || key === '_') {
      event.preventDefault()
      handleZoomBy(1 / IMAGE_VIEW_ZOOM_STEP)
      return
    }
    if (key === '0') {
      event.preventDefault()
      handleFit()
      return
    }
    if (key === '1') {
      event.preventDefault()
      handleActual()
      return
    }
    if (key === 'r') {
      event.preventDefault()
      handleRotate(1)
      return
    }
    if (key === 'R') {
      event.preventDefault()
      handleRotate(-1)
    }
  }

  const dimensions = loaded ? { width: load.width, height: load.height } : null
  const saveDisabledReason = !loaded
    ? t(($) => $.imageViewer.saveDisabledLoading)
    : cachedState?.path === activeFile.absolutePath && !cachedState.cached
      ? t(($) => $.imageViewer.saveUnavailable)
      : null

  return (
    <>
      <Dialog.Root
        open
        modal={false}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      >
        <Dialog.Portal>
          <Dialog.Content
            data-testid="image-viewer"
            data-layout="viewer"
            onEscapeKeyDown={handleEscape}
            onPointerDownOutside={(event) => event.preventDefault()}
            onInteractOutside={(event) => event.preventDefault()}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onKeyDown={handleKeyDown}
            className="fixed inset-x-0 bottom-0 z-50 flex flex-col overflow-hidden border-t border-border bg-glass-bg outline-none"
            style={{ top: titlebarOffset }}
          >
            <Dialog.Description className="sr-only">
              {t(($) => $.imageViewer.description)}
            </Dialog.Description>

            <ImageViewerTopBar
              viewMode={viewMode}
              activeFile={activeFile}
              current={activeIndex + 1}
              total={visibleFiles.length}
              infoOpen={infoOpen}
              canSwitchView={canSwitchView}
              onToggleInfo={() => setInfoOpen((open) => !open)}
              onSelectView={handleSelectView}
              onClose={onClose}
            />

            {viewMode === 'gallery' ? (
              <ImageGallery
                sessionId={sessionId}
                files={visibleFiles}
                activeIndex={activeIndex}
                thumbnailService={thumbnailService}
                onOpen={handleOpenFromGallery}
              />
            ) : (
              <div className="flex min-h-0 flex-1">
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  <div className="relative flex min-h-0 flex-1">
                    <div className="flex min-h-0 flex-1 motion-safe:animate-viewer-enter">
                      <ImageViewerStage
                        stageRef={stageRef}
                        url={url}
                        file={activeFile}
                        load={load}
                        transform={viewport}
                        effectiveScale={scale}
                        stageSize={stageSize}
                        canPan={canPan}
                        showNavigation={visibleFiles.length > 1}
                        canPrev={activeIndex > 0}
                        canNext={activeIndex < visibleFiles.length - 1}
                        onPrev={() => selectIndex(activeIndex - 1)}
                        onNext={() => selectIndex(activeIndex + 1)}
                        onRetry={handleRetry}
                        onZoomAt={handleZoomAt}
                        onPanBy={handlePanBy}
                        onToggleDoubleClick={handleToggleDoubleClick}
                        onImageLoaded={handleImageLoaded}
                      />
                    </div>

                    <ImageViewerDock
                      percentage={percentage}
                      isFit={viewport.zoom === null}
                      isActual={viewport.zoom === 1}
                      disabled={!loaded}
                      canZoomIn={canZoomIn}
                      canZoomOut={canZoomOut}
                      canSave={canSave}
                      saving={saving}
                      saveDisabledReason={saveDisabledReason}
                      canToggleFilmstrip={canSwitchView}
                      filmstripOpen={filmstripOpen}
                      onToggleFilmstrip={() => setFilmstripOpen((open) => !open)}
                      onZoomIn={() => handleZoomBy(IMAGE_VIEW_ZOOM_STEP)}
                      onZoomOut={() => handleZoomBy(1 / IMAGE_VIEW_ZOOM_STEP)}
                      onZoomTo={handleZoomTo}
                      onFit={handleFit}
                      onActual={handleActual}
                      onRotateLeft={() => handleRotate(-1)}
                      onRotateRight={() => handleRotate(1)}
                      onSave={() => void save()}
                      onDelete={onDeleteImage ? () => setDeleteDialogOpen(true) : undefined}
                      deleting={deleting}
                    />
                  </div>

                  {filmstripOpen && canSwitchView && (
                    <ImageFilmstrip
                      sessionId={sessionId}
                      files={visibleFiles}
                      activeIndex={activeIndex}
                      thumbnailService={thumbnailService}
                      onSelect={selectIndex}
                    />
                  )}
                </div>

                {infoOpen && (
                  <aside
                    data-testid="image-info-drawer"
                    aria-label={t(($) => $.imageViewer.info.title)}
                    className="flex w-65 shrink-0 flex-col overflow-y-auto border-l border-border bg-glass-bg"
                  >
                    <ImageInfoPanel
                      file={activeFile}
                      dimensions={dimensions}
                      decoderInfo={decoderInfo}
                    />
                  </aside>
                )}
              </div>
            )}

            <span className="sr-only" aria-live="polite">
              {t(($) => $.imageViewer.position, {
                current: activeIndex + 1,
                total: visibleFiles.length,
              })}{' '}
              {activeFile.name}
            </span>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {onDeleteImage && (
        <ConfirmationDialog
          open={deleteDialogOpen}
          onClose={() => setDeleteDialogOpen(false)}
          onConfirm={handleConfirmDelete}
          title={t(($) => $.confirmationDialog.confirmDeleteTitle)}
          message={t(($) => $.imageViewer.deleteConfirmMessage, { name: activeFile.name })}
          confirmText={t(($) => $.common.action.delete)}
          confirmTestId="confirm-delete-image"
          type="danger"
        />
      )}
    </>
  )
}

export const ImageViewer = ({
  sessionId,
  files,
  initialPath,
  onClose,
  thumbnailService,
  onDeleteImage,
}: ImageViewerProps) => {
  const initialFile = files.find((file) => file.absolutePath === initialPath) ?? files[0]
  const [service] = useState<ThumbnailService>(
    () => thumbnailService ?? getSharedThumbnailService(),
  )

  if (!initialFile) return null

  return (
    <ImageViewerContent
      sessionId={sessionId}
      files={files}
      initialPath={initialPath}
      initialFile={initialFile}
      onClose={onClose}
      thumbnailService={service}
      onDeleteImage={onDeleteImage}
    />
  )
}
