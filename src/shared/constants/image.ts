export const IMAGE_PROTOCOL_SCHEME = 'rivet-image'
export const IMAGE_PROTOCOL_HOST = 'media'

export const IMAGE_VIEW_MAX_ZOOM = 8
export const IMAGE_VIEW_ZOOM_STEP = 1.25
export const IMAGE_VIEW_WHEEL_ZOOM_SENSITIVITY = 0.0015
export const IMAGE_VIEW_ROTATION_STEP = 90
export const IMAGE_VIEW_ZOOM_EPSILON = 0.001
export const IMAGE_VIEW_MIN_FIT_RATIO = 0.5
export const IMAGE_VIEW_FIT_PADDING = 32

export const IMAGE_THUMBNAIL_MAX_EDGE = 112
export const IMAGE_THUMBNAIL_QUALITY = 0.8
export const IMAGE_THUMBNAIL_CONCURRENCY = 2
export const IMAGE_THUMBNAIL_HIGH_PRIORITY_RADIUS = 2

export const IMAGE_MEMORY_CACHE_MAX_BYTES = 32 * 1024 * 1024
export const IMAGE_MEMORY_CACHE_MAX_ENTRIES = 400
export const IMAGE_DISK_CACHE_MAX_BYTES = 512 * 1024 * 1024

/** Chromium 原生可解码的图片扩展名 → MIME；HEIC/TIFF/PSD/RAW 不在其中。 */
export const VIEWABLE_IMAGE_MIME_TYPES: Readonly<Record<string, string>> = {
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jfif: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
}

/** 宽高比约分后的最大项数，超过则改用小数形式 `W:H`。 */
export const IMAGE_ASPECT_RATIO_MAX_TERMS = 100
export const IMAGE_ASPECT_RATIO_DECIMALS = 2
export const IMAGE_MEGAPIXEL_DIVISOR = 1_000_000
export const IMAGE_MEGAPIXEL_DECIMALS = 1

/** 解码格式的展示名称，供图片信息面板使用。 */
export const IMAGE_FORMAT_LABELS: Readonly<Record<string, string>> = {
  'image/avif': 'AVIF',
  'image/bmp': 'BMP',
  'image/gif': 'GIF',
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/svg+xml': 'SVG',
  'image/webp': 'WebP',
  'image/x-icon': 'ICO',
}
