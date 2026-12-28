import {
  IMAGE_ASPECT_RATIO_DECIMALS,
  IMAGE_ASPECT_RATIO_MAX_TERMS,
  IMAGE_MEGAPIXEL_DECIMALS,
  IMAGE_MEGAPIXEL_DIVISOR,
} from '@shared/constants/image.js'

export interface ColorSpaceLike {
  primaries?: string | null
  transfer?: string | null
}

function greatestCommonDivisor(a: number, b: number): number {
  let left = Math.abs(a)
  let right = Math.abs(b)
  while (right !== 0) {
    const remainder = left % right
    left = right
    right = remainder
  }
  return left
}

export function formatAspectRatio(width: number, height: number): string | undefined {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return undefined
  }
  const divisor = greatestCommonDivisor(width, height)
  const ratioWidth = width / divisor
  const ratioHeight = height / divisor
  if (ratioWidth <= IMAGE_ASPECT_RATIO_MAX_TERMS && ratioHeight <= IMAGE_ASPECT_RATIO_MAX_TERMS) {
    return `${ratioWidth}:${ratioHeight}`
  }
  return `${(width / height).toFixed(IMAGE_ASPECT_RATIO_DECIMALS)}:1`
}

export function formatMegapixels(width: number, height: number): string | undefined {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return undefined
  }
  const megapixels = (width * height) / IMAGE_MEGAPIXEL_DIVISOR
  return `${megapixels.toFixed(IMAGE_MEGAPIXEL_DECIMALS)} MP`
}

export function formatColorSpace(
  colorSpace: ColorSpaceLike | null | undefined,
): string | undefined {
  if (!colorSpace) return undefined
  const primaries = colorSpace.primaries ?? undefined
  const transfer = colorSpace.transfer ?? undefined
  if (!primaries && !transfer) return undefined

  if (primaries === 'bt709' && transfer === 'iec61966-2-1') return 'sRGB'
  if (primaries === 'bt709' && transfer === 'bt709') return 'BT.709'
  if (primaries === 'bt2020' && transfer === 'pq') return 'BT.2020 PQ'
  if (primaries === 'bt2020' && transfer === 'hlg') return 'BT.2020 HLG'
  if (primaries === 'smpte432' && transfer === 'iec61966-2-1') return 'Display P3'
  return [primaries, transfer].filter(Boolean).join(' / ')
}
