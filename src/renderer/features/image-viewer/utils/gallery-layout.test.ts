import { describe, expect, it } from 'vitest'
import {
  GALLERY_CAPTION_GAP,
  GALLERY_CAPTION_HEIGHT,
  GALLERY_DEFAULT_ASPECT_RATIO,
  GALLERY_FALLBACK_WIDTH,
  GALLERY_PADDING,
  GALLERY_ROW_GAP,
  GALLERY_TARGET_ROW_HEIGHT,
  GALLERY_TILE_GAP,
  computeGalleryLayout,
  normalizeAspectRatio,
  visibleGalleryRows,
} from './gallery-layout.js'

describe('gallery layout', () => {
  it('normalizes invalid aspect ratios to the default', () => {
    expect(normalizeAspectRatio(1.5)).toBe(1.5)
    expect(normalizeAspectRatio(0)).toBe(GALLERY_DEFAULT_ASPECT_RATIO)
    expect(normalizeAspectRatio(-2)).toBe(GALLERY_DEFAULT_ASPECT_RATIO)
    expect(normalizeAspectRatio(Number.NaN)).toBe(GALLERY_DEFAULT_ASPECT_RATIO)
  })

  it('fills a full row to the available width and keeps gaps and padding', () => {
    const layout = computeGalleryLayout([1, 1, 1], 400)
    const available = 400 - GALLERY_PADDING * 2

    expect(layout.effectiveWidth).toBe(400)
    expect(layout.rows).toHaveLength(1)
    const row = layout.rows[0]
    expect(row).toBeDefined()
    if (!row) return
    expect(row.top).toBe(GALLERY_PADDING)
    expect(row.height).toBeCloseTo(row.imageHeight + GALLERY_CAPTION_GAP + GALLERY_CAPTION_HEIGHT)

    const widths = row.items.map((item) => item.width)
    const totalWidth = widths.reduce((sum, width) => sum + width, 0) + GALLERY_TILE_GAP * 2
    expect(totalWidth).toBeCloseTo(available)

    const first = row.items[0]
    const second = row.items[1]
    const third = row.items[2]
    expect(first?.left).toBe(GALLERY_PADDING)
    expect(second?.left).toBeCloseTo(GALLERY_PADDING + (first?.width ?? 0) + GALLERY_TILE_GAP)
    expect(third?.left).toBeCloseTo(
      GALLERY_PADDING + (first?.width ?? 0) + (second?.width ?? 0) + GALLERY_TILE_GAP * 2,
    )
    expect((third?.left ?? 0) + (third?.width ?? 0)).toBeCloseTo(400 - GALLERY_PADDING)
    expect(row.imageHeight).toBeLessThan(GALLERY_TARGET_ROW_HEIGHT)
    expect(layout.totalHeight).toBeCloseTo(GALLERY_PADDING + row.height + GALLERY_PADDING)
  })

  it('leaves a partial last row at target height without stretching it', () => {
    const layout = computeGalleryLayout([1.5, 1, 1], 400)
    expect(layout.rows).toHaveLength(2)
    const firstRow = layout.rows[0]
    const lastRow = layout.rows[1]
    expect(firstRow).toBeDefined()
    expect(lastRow).toBeDefined()
    if (!firstRow || !lastRow) return

    expect(firstRow.items.map((item) => item.index)).toEqual([0, 1])
    expect(firstRow.imageHeight).toBeCloseTo((400 - GALLERY_PADDING * 2 - GALLERY_TILE_GAP) / 2.5)
    expect(lastRow.items.map((item) => item.index)).toEqual([2])
    expect(lastRow.imageHeight).toBe(GALLERY_TARGET_ROW_HEIGHT)
    expect(lastRow.items[0]?.width).toBeCloseTo(GALLERY_TARGET_ROW_HEIGHT)
    expect(lastRow.items[0]?.left).toBe(GALLERY_PADDING)
    expect(lastRow.top).toBeCloseTo(firstRow.top + firstRow.height + GALLERY_ROW_GAP)
  })

  it('shrinks a single wide image to fit the row width', () => {
    const layout = computeGalleryLayout([3], 400)
    const row = layout.rows[0]
    expect(row).toBeDefined()
    if (!row) return
    expect(row.imageHeight).toBeCloseTo((400 - GALLERY_PADDING * 2) / 3)
    expect(row.items[0]?.left).toBe(GALLERY_PADDING)
    expect((row.items[0]?.left ?? 0) + (row.items[0]?.width ?? 0)).toBeCloseTo(
      400 - GALLERY_PADDING,
    )
  })

  it('falls back to a usable width when the container has not been measured', () => {
    const layout = computeGalleryLayout([1], 0)
    expect(layout.effectiveWidth).toBe(GALLERY_FALLBACK_WIDTH)
    expect(layout.rows[0]?.imageHeight).toBe(GALLERY_TARGET_ROW_HEIGHT)
    expect(computeGalleryLayout([], 400)).toMatchObject({
      rows: [],
      totalHeight: GALLERY_PADDING * 2,
    })
  })

  it('renders only rows near the viewport with overscan', () => {
    const layout = computeGalleryLayout(
      Array.from({ length: 12 }, () => 1),
      400,
    )
    expect(layout.rows).toHaveLength(4)

    const atTop = visibleGalleryRows(layout.rows, 0, 150)
    expect(atTop.map((row) => row.index)).toEqual([0, 1, 2])

    const middle = visibleGalleryRows(layout.rows, 500, 200)
    expect(middle.map((row) => row.index)).toEqual([1, 2, 3])

    expect(visibleGalleryRows(layout.rows, 5000, 200)).toEqual([])
  })
})
