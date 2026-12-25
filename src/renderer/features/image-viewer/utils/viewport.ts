import {
  IMAGE_VIEW_FIT_PADDING,
  IMAGE_VIEW_MIN_SCALE,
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
  // 适应窗口：在保持宽高比的前提下把整张图片缩放到适配舞台可显示区域（小图也会放大）。
  // 进入单图时的默认选择由查看器按 fit < 1 决定：大于页面用适应窗口，小于页面用原始大小。
  return Math.min(availableWidth / dims.width, availableHeight / dims.height)
}

/** 不限制最大放大倍数；仅以极小值兜底，避免缩放到 0 导致图片消失和除零。 */
export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1
  return Math.max(IMAGE_VIEW_MIN_SCALE, scale)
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
  const target = clampScale(base * factor)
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

export interface RenderedImageBox {
  width: number
  height: number
  left: number
  top: number
}

/**
 * 把当前视口换算成图片元素的布局尺寸与左上角位置：
 * 用 width/height 缩放让浏览器按高质量重采样绘制位图，再按设备像素取整尺寸和位置，
 * 避免 `transform: scale()` 的双线性降采样与半像素偏移造成的发虚。
 */
export function renderedImageBox(
  transform: ViewportTransform,
  image: ViewportSize,
  scale: number,
  viewport: ViewportSize,
  devicePixelRatio: number,
): RenderedImageBox {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  const snap = (value: number): number => Math.round(value * dpr) / dpr
  const widthInDevice = Math.max(1, Math.round(image.width * scale * dpr))
  let heightInDevice = Math.max(1, Math.round(image.height * scale * dpr))
  const normalized = normalizeRotation(transform.rotation)
  if (
    (normalized === IMAGE_VIEW_ROTATION_STEP || normalized === IMAGE_VIEW_ROTATION_STEP * 3) &&
    (widthInDevice - heightInDevice) % 2 !== 0
  ) {
    // 90/270 度旋转后两条对边都要落在设备像素上：宽高设备像素同奇偶才能让旋转后的边界仍对齐
    heightInDevice += 1
  }
  const width = widthInDevice / dpr
  const height = heightInDevice / dpr
  const centerX = viewport.width / 2 + transform.offsetX
  const centerY = viewport.height / 2 + transform.offsetY
  return {
    width,
    height,
    left: snap(centerX - width / 2),
    top: snap(centerY - height / 2),
  }
}
