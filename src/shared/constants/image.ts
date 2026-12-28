export const IMAGE_PROTOCOL_SCHEME = 'rivet-image'
export const IMAGE_PROTOCOL_HOST = 'media'

export const IMAGE_VIEW_ZOOM_STEP = 1.25
export const IMAGE_VIEW_WHEEL_ZOOM_SENSITIVITY = 0.0015
export const IMAGE_VIEW_ROTATION_STEP = 90
export const IMAGE_VIEW_ZOOM_EPSILON = 0.001
/** 仅作为缩放下限的数值保护，避免缩到 0；不设最大放大倍数。 */
export const IMAGE_VIEW_MIN_SCALE = 0.01
export const IMAGE_VIEW_FIT_PADDING = 32

export const IMAGE_THUMBNAIL_MAX_EDGE = 384
export const IMAGE_THUMBNAIL_QUALITY = 0.8
export const IMAGE_THUMBNAIL_CONCURRENCY = 2
/** 胶片条当前图前后优先加载的张数。 */
export const IMAGE_THUMBNAIL_HIGH_PRIORITY_RADIUS = 3
/** 缩略图规格标记：规格变化时磁盘缓存键随之变化，旧规格缩略图自然失效。 */
export const IMAGE_THUMBNAIL_CACHE_SPEC = `w${IMAGE_THUMBNAIL_MAX_EDGE}-q${IMAGE_THUMBNAIL_QUALITY}`

/**
 * 缩略图内存缓存高水位：只存 data URL 字符串，数量受像素密度与并发显示约束。
 * 64 位桌面环境放宽到 96MB / 2000 条，普通目录可整目录驻留；
 * 列表/宫格与查看器共享同一份缓存，超出预算时优先淘汰当前无需求的旧条目。
 */
export const IMAGE_MEMORY_CACHE_MAX_BYTES = 96 * 1024 * 1024
export const IMAGE_MEMORY_CACHE_MAX_ENTRIES = 2000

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
