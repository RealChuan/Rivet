import {
  IMAGE_VIEW_FIT_PADDING,
  IMAGE_VIEW_MAX_ZOOM,
  IMAGE_VIEW_MIN_FIT_RATIO,
  IMAGE_VIEW_ROTATION_STEP,
} from '@shared/constants/image.js'

export interface ViewportSize {
  width: number
  height: number
}

export interface ViewportPoint {
  x: number
  y: number
}

export interface ViewportTransform {
  /** `null` 表示适应窗口模式，缩放比例由舞台与图片尺寸实时推导。 */
  zoom: number | null
  offsetX: number
  offsetY: number
  rotation: number
}

export const INITIAL_VIEWPORT: ViewportTransform = {
  zoom: null,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
}

const FULL_TURN_DEGREES = IMAGE_VIEW_ROTATION_STEP * 4

export function normalizeRotation(rotation: number): number {
  return ((rotation % FULL_TURN_DEGREES) + FULL_TURN_DEGREES) % FULL_TURN_DEGREES
}

export function displayDimensions(image: ViewportSize, rotation: number): ViewportSize {
  const normalized = normalizeRotation(rotation)
  if (normalized === IMAGE_VIEW_ROTATION_STEP || normalized === IMAGE_VIEW_ROTATION_STEP * 3) {
    return { width: image.height, height: image.width }
  }
  return { width: image.width, height: image.height }
}

export function fitScale(viewport: ViewportSize, image: ViewportSize, rotation: number): number {
  const dims = displayDimensions(image, rotation)
  if (dims.width <= 0 || dims.height <= 0) return 1
  if (viewport.width <= 0 || viewport.height <= 0) return 1
  const availableWidth = viewport.width - IMAGE_VIEW_FIT_PADDING
  const availableHeight = viewport.height - IMAGE_VIEW_FIT_PADDING
  if (availableWidth <= 0 || availableHeight <= 0) return 1
  return Math.min(1, availableWidth / dims.width, availableHeight / dims.height)
}

export function clampScale(scale: number, fit: number): number {
  const min = fit * IMAGE_VIEW_MIN_FIT_RATIO
  return Math.min(IMAGE_VIEW_MAX_ZOOM, Math.max(min, scale))
}

export function effectiveScale(transform: ViewportTransform, fit: number): number {
  return transform.zoom ?? fit
}

function clampAxis(offset: number, contentSize: number, viewportSize: number): number {
  if (contentSize <= viewportSize) return 0
  const limit = (contentSize - viewportSize) / 2
  return Math.min(limit, Math.max(-limit, offset))
}

export function clampOffset(
  transform: ViewportTransform,
  fit: number,
  viewport: ViewportSize,
  image: ViewportSize,
): ViewportTransform {
  const scale = effectiveScale(transform, fit)
  const dims = displayDimensions(image, transform.rotation)
  const offsetX = clampAxis(transform.offsetX, dims.width * scale, viewport.width)
  const offsetY = clampAxis(transform.offsetY, dims.height * scale, viewport.height)
  if (offsetX === transform.offsetX && offsetY === transform.offsetY) return transform
  return { ...transform, offsetX, offsetY }
}

export function zoomAt(
  transform: ViewportTransform,
  factor: number,
  anchor: ViewportPoint,
  fit: number,
  viewport: ViewportSize,
  image: ViewportSize,
): ViewportTransform {
  const base = effectiveScale(transform, fit)
  const target = clampScale(base * factor, fit)
  if (!Number.isFinite(target) || target === base) {
    return clampOffset(transform, fit, viewport, image)
  }
  const ratio = target / base
  const offsetX = anchor.x + ratio * (transform.offsetX - anchor.x)
  const offsetY = anchor.y + ratio * (transform.offsetY - anchor.y)
  return clampOffset({ ...transform, zoom: target, offsetX, offsetY }, fit, viewport, image)
}

export function zoomBy(
  transform: ViewportTransform,
  factor: number,
  fit: number,
  viewport: ViewportSize,
  image: ViewportSize,
): ViewportTransform {
  return zoomAt(transform, factor, { x: 0, y: 0 }, fit, viewport, image)
}

export function panBy(
  transform: ViewportTransform,
  deltaX: number,
  deltaY: number,
  fit: number,
  viewport: ViewportSize,
  image: ViewportSize,
): ViewportTransform {
  if (transform.zoom === null) return transform
  return clampOffset(
    { ...transform, offsetX: transform.offsetX + deltaX, offsetY: transform.offsetY + deltaY },
    fit,
    viewport,
    image,
  )
}

export function rotateViewport(transform: ViewportTransform, direction: 1 | -1): ViewportTransform {
  return {
    ...transform,
    rotation: normalizeRotation(transform.rotation + direction * IMAGE_VIEW_ROTATION_STEP),
    offsetX: 0,
    offsetY: 0,
  }
}

export function setFit(transform: ViewportTransform): ViewportTransform {
  return { ...transform, zoom: null, offsetX: 0, offsetY: 0 }
}

export function setActual(transform: ViewportTransform): ViewportTransform {
  return { ...transform, zoom: 1, offsetX: 0, offsetY: 0 }
}

export function percentageOf(transform: ViewportTransform, fit: number): number {
  return Math.round(effectiveScale(transform, fit) * 100)
}
