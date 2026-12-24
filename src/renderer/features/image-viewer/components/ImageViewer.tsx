import type React from 'react'
import { PanelRightClose, PanelRightOpen, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Group, Panel, type PanelSize } from 'react-resizable-panels'
import type { FileInfo } from '@shared/types/index.js'
import {
  IMAGE_VIEW_MAX_ZOOM,
  IMAGE_VIEW_MIN_FIT_RATIO,
  IMAGE_VIEW_ZOOM_EPSILON,
  IMAGE_VIEW_ZOOM_STEP,
} from '@shared/constants/image.js'
import { imageMimeTypeOf } from '@shared/utils/index.js'
import type { FloatingWindowSize } from '../../../hooks/use-floating-window.js'
import { imageApi } from '../../../api/image.js'
import { ConfirmationDialog } from '../../../components/common/ConfirmationDialog.js'
import { FloatingDialog, IconButton, ResizeSeparator } from '../../../components/ui/index.js'
import { useElementSize } from '../hooks/use-element-size.js'
import { useImageDecoderInfo } from '../hooks/use-image-decoder-info.js'
import { useImageLoad } from '../hooks/use-image-load.js'
import { useSaveImage } from '../hooks/use-save-image.js'
import { createThumbnailService, type ThumbnailService } from '../utils/thumbnail-service.js'
import {
  INITIAL_VIEWPORT,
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
import { ImageSidebar } from './ImageSidebar.js'
import { ImageViewerDock } from './ImageViewerDock.js'
import { ImageViewerStage } from './ImageViewerStage.js'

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

const MIN_DIALOG_WIDTH = 760
const MIN_DIALOG_HEIGHT = 420
const MAX_DIALOG_WIDTH = 1240
const MAX_DIALOG_HEIGHT = 860
const DIALOG_VIEWPORT_GAP = 64
const SIDEBAR_DEFAULT_WIDTH = 280
const SIDEBAR_MIN_WIDTH = 220
const SIDEBAR_MAX_WIDTH = 520
const STAGE_MIN_WIDTH = 360
/** 侧栏收起后右上角控件直接浮在舞台上，需要玻璃底与描边保证可见 */
const FLOATING_CONTROL_CLASS =
  'border border-glass-border bg-glass-bg/80 shadow-sm backdrop-blur-md'

function getInitialDialogSize(): FloatingWindowSize {
  const viewportWidth = typeof window === 'undefined' ? 1100 : window.innerWidth
  const viewportHeight = typeof window === 'undefined' ? 700 : window.innerHeight
  return {
    width: Math.min(
      MAX_DIALOG_WIDTH,
      Math.max(MIN_DIALOG_WIDTH, viewportWidth - DIALOG_VIEWPORT_GAP),
    ),
    height: Math.min(
      MAX_DIALOG_HEIGHT,
      Math.max(MIN_DIALOG_HEIGHT, viewportHeight - DIALOG_VIEWPORT_GAP),
    ),
  }
}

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
  const [cachedState, setCachedState] = useState<{ path: string; cached: boolean } | null>(null)
  const [dialogSize] = useState<FloatingWindowSize>(getInitialDialogSize)
  const [deletedPaths, setDeletedPaths] = useState<ReadonlySet<string>>(() => new Set())
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [sidebarVisible, setSidebarVisible] = useState(true)
  const [sidebarDefaultWidth, setSidebarDefaultWidth] = useState(SIDEBAR_DEFAULT_WIDTH)
  const sidebarWidthRef = useRef(SIDEBAR_DEFAULT_WIDTH)
  const stageRef = useRef<HTMLDivElement>(null)

  const visibleFiles = files.filter((file) => !deletedPaths.has(file.absolutePath))
  const foundIndex = visibleFiles.findIndex((file) => file.absolutePath === activePath)
  const activeIndex = foundIndex >= 0 ? foundIndex : 0
  const activeFile = visibleFiles[activeIndex] ?? initialFile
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
  const canZoomIn = loaded && scale < IMAGE_VIEW_MAX_ZOOM - IMAGE_VIEW_ZOOM_EPSILON
  const canZoomOut = loaded && scale > fit * IMAGE_VIEW_MIN_FIT_RATIO + IMAGE_VIEW_ZOOM_EPSILON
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

  useEffect(() => {
    return () => {
      thumbnailService.dispose()
    }
  }, [thumbnailService])

  const selectIndex = (index: number): void => {
    const target = visibleFiles[index]
    if (!target) return
    setActivePath(target.absolutePath)
    setAttempt(0)
    setViewport(INITIAL_VIEWPORT)
  }

  const handleZoomAt = (factor: number, anchor: ViewportPoint): void => {
    if (!loaded) return
    setViewport((previous) => zoomAt(previous, factor, anchor, fit, stageSize, imageSize))
  }

  const handleZoomBy = (factor: number): void => {
    if (!loaded) return
    setViewport((previous) => zoomBy(previous, factor, fit, stageSize, imageSize))
  }

  const handleFit = (): void => setViewport((previous) => setFit(previous))
  const handleActual = (): void => setViewport((previous) => setActual(previous))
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
      } else {
        onClose()
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleSidebarResize = useCallback((size: PanelSize): void => {
    sidebarWidthRef.current = Math.round(size.inPixels)
  }, [])

  const handleToggleSidebar = (): void => {
    if (!sidebarVisible) setSidebarDefaultWidth(sidebarWidthRef.current)
    setSidebarVisible((visible) => !visible)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented) return
    if (event.target instanceof HTMLElement && event.target.closest('[role="separator"]')) return
    const key = event.key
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
      return
    }
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 's') {
      event.preventDefault()
      void save()
    }
  }

  const dimensions = loaded ? { width: load.width, height: load.height } : null
  const floatingControlClass = sidebarVisible ? '' : FLOATING_CONTROL_CLASS
  const saveDisabledReason = !loaded
    ? t(($) => $.imageViewer.saveDisabledLoading)
    : cachedState?.path === activeFile.absolutePath && !cachedState.cached
      ? t(($) => $.imageViewer.saveUnavailable)
      : null

  return (
    <>
      <FloatingDialog
        open
        onClose={onClose}
        width={dialogSize.width}
        height={dialogSize.height}
        minWidth={MIN_DIALOG_WIDTH}
        minHeight={MIN_DIALOG_HEIGHT}
        resizable
        contentLayout="flush"
        onKeyDown={handleKeyDown}
      >
        <Dialog.Description className="sr-only">
          {t(($) => $.imageViewer.description)}
        </Dialog.Description>

        <div className="relative flex min-h-0 min-w-0 flex-1">
          <Group orientation="horizontal" className="flex min-h-0 min-w-0 flex-1">
            <Panel id="image-stage-panel" minSize={STAGE_MIN_WIDTH} className="min-w-0">
              <div className="relative flex h-full min-h-0 min-w-0 flex-col">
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
                />
                <div className="flex min-h-12 shrink-0 items-center justify-center border-t border-border bg-glass-bg px-3 py-1.5">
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
                    onZoomIn={() => handleZoomBy(IMAGE_VIEW_ZOOM_STEP)}
                    onZoomOut={() => handleZoomBy(1 / IMAGE_VIEW_ZOOM_STEP)}
                    onFit={handleFit}
                    onActual={handleActual}
                    onRotateLeft={() => handleRotate(-1)}
                    onRotateRight={() => handleRotate(1)}
                    onSave={() => void save()}
                    onDelete={onDeleteImage ? () => setDeleteDialogOpen(true) : undefined}
                    deleting={deleting}
                  />
                </div>
              </div>
            </Panel>

            {sidebarVisible && (
              <>
                <ResizeSeparator />
                <Panel
                  id="image-sidebar-panel"
                  defaultSize={sidebarDefaultWidth}
                  minSize={SIDEBAR_MIN_WIDTH}
                  maxSize={SIDEBAR_MAX_WIDTH}
                  groupResizeBehavior="preserve-pixel-size"
                  onResize={handleSidebarResize}
                >
                  <ImageSidebar
                    sessionId={sessionId}
                    files={visibleFiles}
                    activeIndex={activeIndex}
                    activeFile={activeFile}
                    dimensions={dimensions}
                    decoderInfo={decoderInfo}
                    onSelect={selectIndex}
                    thumbnailService={thumbnailService}
                  />
                </Panel>
              </>
            )}
          </Group>

          <div className="absolute right-2.5 top-2.5 z-20 flex items-center gap-1">
            <IconButton
              size="md"
              label={
                sidebarVisible
                  ? t(($) => $.imageViewer.hideSidebar)
                  : t(($) => $.imageViewer.showSidebar)
              }
              onClick={handleToggleSidebar}
              className={floatingControlClass}
            >
              {sidebarVisible ? (
                <PanelRightClose className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </IconButton>
            <IconButton
              variant="close"
              size="md"
              label={t(($) => $.common.close)}
              onClick={onClose}
              className={floatingControlClass}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </div>
        </div>

        <span className="sr-only" aria-live="polite">
          {t(($) => $.imageViewer.position, {
            current: activeIndex + 1,
            total: visibleFiles.length,
          })}{' '}
          {activeFile.name}
        </span>
      </FloatingDialog>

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
  const [service] = useState<ThumbnailService>(() => thumbnailService ?? createThumbnailService())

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
