/** 相册联系表的等高行布局：满行按比例均摊宽度，末行保持目标行高左对齐。 */

export const GALLERY_TARGET_ROW_HEIGHT = 176
export const GALLERY_PADDING = 12
export const GALLERY_TILE_GAP = 4
export const GALLERY_ROW_GAP = 12
export const GALLERY_CAPTION_GAP = 4
export const GALLERY_CAPTION_HEIGHT = 20
export const GALLERY_DEFAULT_ASPECT_RATIO = 4 / 3
export const GALLERY_FALLBACK_WIDTH = 960
export const GALLERY_FALLBACK_HEIGHT = 800
export const GALLERY_OVERSCAN_ROWS = 2

export interface GalleryLayoutItem {
  index: number
  left: number
  width: number
}

export interface GalleryLayoutRow {
  index: number
  top: number
  imageHeight: number
  /** 图片区 + 图注的总高度，不含行间距。 */
  height: number
  items: GalleryLayoutItem[]
}

export interface GalleryLayout {
  effectiveWidth: number
  rows: GalleryLayoutRow[]
  totalHeight: number
}

export function normalizeAspectRatio(ratio: number): number {
  return Number.isFinite(ratio) && ratio > 0 ? ratio : GALLERY_DEFAULT_ASPECT_RATIO
}

export function computeGalleryLayout(
  aspectRatios: readonly number[],
  containerWidth: number,
): GalleryLayout {
  const effectiveWidth =
    Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : GALLERY_FALLBACK_WIDTH
  const available = Math.max(1, effectiveWidth - GALLERY_PADDING * 2)
  const rows: GalleryLayoutRow[] = []
  let rowStart = 0
  let ratioSum = 0

  const finalizeRow = (end: number, fullRow: boolean): void => {
    const count = end - rowStart
    if (count === 0) return
    const gapWidth = GALLERY_TILE_GAP * (count - 1)
    const imageHeight = fullRow ? (available - gapWidth) / ratioSum : GALLERY_TARGET_ROW_HEIGHT
    const previous = rows.at(-1)
    const top = previous ? previous.top + previous.height + GALLERY_ROW_GAP : GALLERY_PADDING
    const items: GalleryLayoutItem[] = []
    let left = GALLERY_PADDING
    for (let itemIndex = rowStart; itemIndex < end; itemIndex += 1) {
      const ratio = normalizeAspectRatio(aspectRatios[itemIndex] ?? GALLERY_DEFAULT_ASPECT_RATIO)
      const itemWidth = ratio * imageHeight
      items.push({ index: itemIndex, left, width: itemWidth })
      left += itemWidth + GALLERY_TILE_GAP
    }
    rows.push({
      index: rows.length,
      top,
      imageHeight,
      height: imageHeight + GALLERY_CAPTION_GAP + GALLERY_CAPTION_HEIGHT,
      items,
    })
    rowStart = end
    ratioSum = 0
  }

  for (let itemIndex = 0; itemIndex < aspectRatios.length; itemIndex += 1) {
    ratioSum += normalizeAspectRatio(aspectRatios[itemIndex] ?? GALLERY_DEFAULT_ASPECT_RATIO)
    const count = itemIndex - rowStart + 1
    const projectedWidth = ratioSum * GALLERY_TARGET_ROW_HEIGHT + GALLERY_TILE_GAP * (count - 1)
    if (projectedWidth >= available) finalizeRow(itemIndex + 1, true)
  }
  finalizeRow(aspectRatios.length, false)

  const lastRow = rows.at(-1)
  return {
    effectiveWidth,
    rows,
    totalHeight: lastRow ? lastRow.top + lastRow.height + GALLERY_PADDING : GALLERY_PADDING * 2,
  }
}

export function visibleGalleryRows(
  rows: readonly GalleryLayoutRow[],
  scrollTop: number,
  viewportHeight: number,
  overscan = GALLERY_OVERSCAN_ROWS,
): GalleryLayoutRow[] {
  const top = Number.isFinite(scrollTop) && scrollTop > 0 ? scrollTop : 0
  const height =
    Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : GALLERY_FALLBACK_HEIGHT
  const bottom = top + height

  let firstIndex = -1
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]
    if (row && row.top + row.height >= top) {
      firstIndex = index
      break
    }
  }
  if (firstIndex === -1) return []

  let lastIndex = rows.length - 1
  for (let index = firstIndex; index < rows.length; index += 1) {
    const row = rows[index]
    if (row && row.top > bottom) {
      lastIndex = index - 1
      break
    }
  }

  const start = Math.max(0, firstIndex - overscan)
  const end = Math.min(rows.length - 1, lastIndex + overscan)
  return rows.slice(start, end + 1)
}
