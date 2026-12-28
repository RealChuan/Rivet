import { describe, expect, it } from 'vitest'
import {
  INITIAL_VIEWPORT,
  clampOffset,
  clampScale,
  displayDimensions,
  fitScale,
  normalizeRotation,
  panBy,
  percentageOf,
  renderedImageBox,
  rotateViewport,
  setActual,
  setFit,
  zoomAt,
  zoomBy,
  type ViewportTransform,
} from './viewport.js'

const IMAGE = { width: 1000, height: 500 }
const VIEWPORT = { width: 800, height: 600 }

describe('viewport math', () => {
  it('fits the whole image into the available area, downscaling large and upscaling small images', () => {
    expect(fitScale({ width: 800, height: 600 }, { width: 1000, height: 500 }, 0)).toBeCloseTo(
      0.768,
    )
    expect(fitScale({ width: 800, height: 600 }, { width: 1000, height: 500 }, 90)).toBeCloseTo(
      0.568,
    )
    // 适应窗口始终铺满可用区域：小图按比例放大，极小图也按可用区域等比放大。
    expect(fitScale({ width: 800, height: 600 }, { width: 100, height: 100 }, 0)).toBeCloseTo(5.68)
    expect(fitScale({ width: 800, height: 600 }, { width: 16, height: 16 }, 0)).toBeCloseTo(35.5)
    expect(fitScale({ width: 0, height: 0 }, { width: 1000, height: 500 }, 0)).toBe(1)
    expect(fitScale({ width: 800, height: 600 }, { width: 0, height: 0 }, 0)).toBe(1)
  })

  it('normalizes rotation and swaps display dimensions for quarter turns', () => {
    expect(normalizeRotation(-90)).toBe(270)
    expect(normalizeRotation(450)).toBe(90)
    expect(displayDimensions(IMAGE, 90)).toEqual({ width: 500, height: 1000 })
    expect(displayDimensions(IMAGE, 180)).toEqual(IMAGE)
    expect(displayDimensions(IMAGE, 270)).toEqual({ width: 500, height: 1000 })
  })

  it('clamps only the minimum scale and allows unbounded zoom in', () => {
    expect(clampScale(0.1)).toBeCloseTo(0.1)
    expect(clampScale(100)).toBe(100)
    expect(clampScale(0.0001)).toBeCloseTo(0.01)
    expect(clampScale(Number.NaN)).toBe(1)
  })

  it('zooms around the pointer anchor without moving the point under it', () => {
    const fit = 0.5
    const anchor = { x: 100, y: -50 }
    const initial: ViewportTransform = { ...INITIAL_VIEWPORT }
    const zoomed = zoomAt(
      initial,
      2,
      anchor,
      fit,
      { width: 600, height: 600 },
      {
        width: 1000,
        height: 1000,
      },
    )

    expect(zoomed.zoom).toBe(1)
    expect(zoomed.offsetX).toBe(-100)
    expect(zoomed.offsetY).toBe(50)

    const zoomedAgain = zoomAt(
      zoomed,
      2,
      anchor,
      fit,
      { width: 600, height: 600 },
      {
        width: 1000,
        height: 1000,
      },
    )
    expect(zoomedAgain.zoom).toBe(2)
    expect(zoomedAgain.offsetX).toBe(-300)
    expect(zoomedAgain.offsetY).toBe(150)

    // 缩放后再以同一锚点反向缩回，锚点对应的图像点保持贴合。
    const back = zoomAt(
      zoomedAgain,
      0.5,
      anchor,
      fit,
      { width: 600, height: 600 },
      {
        width: 1000,
        height: 1000,
      },
    )
    expect(back.zoom).toBe(1)
    expect(back.offsetX).toBe(-100)
    expect(back.offsetY).toBe(50)
  })

  it('zooms around the center with buttons and clamps to limits', () => {
    const zoomed = zoomBy(INITIAL_VIEWPORT, 1.25, 0.5, VIEWPORT, IMAGE)
    expect(zoomed.zoom).toBeCloseTo(0.625)
    expect(zoomed.offsetX).toBe(0)
    expect(zoomed.offsetY).toBe(0)

    const tiny = zoomBy(INITIAL_VIEWPORT, 0.001, 0.5, VIEWPORT, IMAGE)
    expect(tiny.zoom).toBeCloseTo(0.01)
    const huge = zoomBy(INITIAL_VIEWPORT, 1000, 0.5, VIEWPORT, IMAGE)
    expect(huge.zoom).toBeCloseTo(500)
  })

  it('clamps pan offsets to the scaled image bounds and centers fitting axes', () => {
    const transform: ViewportTransform = {
      zoom: 1,
      offsetX: 500,
      offsetY: 100,
      rotation: 0,
    }
    const clamped = clampOffset(transform, 0.5, VIEWPORT, IMAGE)
    expect(clamped.offsetX).toBe(100)
    expect(clamped.offsetY).toBe(0)
  })

  it('pans only in free zoom and clamps offsets', () => {
    expect(panBy(INITIAL_VIEWPORT, 20, 20, 0.5, VIEWPORT, IMAGE)).toBe(INITIAL_VIEWPORT)
    const free: ViewportTransform = { zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 }
    const moved = panBy(free, 1000, -1000, 0.5, VIEWPORT, IMAGE)
    expect(moved.offsetX).toBe(100)
    expect(moved.offsetY).toBe(0)
  })

  it('rotates in 90-degree steps, resets offsets and keeps zoom', () => {
    const free: ViewportTransform = { zoom: 1.5, offsetX: 40, offsetY: -20, rotation: 0 }
    expect(rotateViewport(free, 1)).toEqual({
      zoom: 1.5,
      offsetX: 0,
      offsetY: 0,
      rotation: 90,
    })
    expect(rotateViewport(INITIAL_VIEWPORT, -1).rotation).toBe(270)
    expect(rotateViewport({ ...free, rotation: 270 }, 1).rotation).toBe(0)
  })

  it('sets fit/actual modes, preserves rotation and reports percentage', () => {
    const rotated: ViewportTransform = { zoom: 2, offsetX: 10, offsetY: 5, rotation: 90 }
    expect(setFit(rotated)).toEqual({ zoom: null, offsetX: 0, offsetY: 0, rotation: 90 })
    expect(setActual(rotated)).toEqual({ zoom: 1, offsetX: 0, offsetY: 0, rotation: 90 })
    expect(percentageOf(INITIAL_VIEWPORT, 0.42)).toBe(42)
    expect(percentageOf(setActual(INITIAL_VIEWPORT), 0.42)).toBe(100)
  })

  it('lays out images at scaled dimensions aligned to device pixels', () => {
    const transform: ViewportTransform = { zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 }
    const stage = { width: 1000, height: 800 }
    expect(renderedImageBox(transform, { width: 1200, height: 800 }, 0.5, stage, 1)).toEqual({
      width: 600,
      height: 400,
      left: 200,
      top: 200,
    })

    // 奇数尺寸在 1x 下取整到整像素，2x 下以 0.5 CSS 像素对齐设备像素
    const odd = renderedImageBox(transform, { width: 901, height: 601 }, 1, stage, 1)
    expect(odd.left).toBe(50)
    expect(odd.top).toBe(100)
    expect(odd.width).toBe(901)
    expect(odd.height).toBe(601)
    expect(Number.isInteger(odd.left)).toBe(true)
    expect(Number.isInteger(odd.top)).toBe(true)
    const retina = renderedImageBox(
      { ...transform, offsetX: 0.3 },
      { width: 901, height: 601 },
      1,
      stage,
      2,
    )
    expect(Number.isInteger(retina.left * 2)).toBe(true)
    expect(retina.width).toBe(901)
    expect(retina.height).toBe(601)
  })

  it('keeps rotated edges on the device grid by matching dimension parity', () => {
    const box = renderedImageBox(
      { zoom: 1, offsetX: 0, offsetY: 0, rotation: 90 },
      { width: 900, height: 601 },
      1,
      { width: 800, height: 800 },
      1,
    )
    expect(box.width).toBe(900)
    expect(box.height).toBe(602)
    expect((box.left + box.width / 2 + box.height / 2) % 1).toBe(0)
    expect((box.top + box.height / 2 + box.width / 2) % 1).toBe(0)
  })
})
