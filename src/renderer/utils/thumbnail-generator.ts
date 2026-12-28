import { IMAGE_THUMBNAIL_MAX_EDGE, IMAGE_THUMBNAIL_QUALITY } from '@shared/constants/image.js'

interface Drawable {
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}

async function decodeDrawable(blob: Blob): Promise<Drawable> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    } catch {
      // SVG 等格式 createImageBitmap 可能失败，回退到 <img> 解码。
    }
  }

  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    await image.decode()
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

function encodeCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  const toBlob = (type: string, quality?: number): Promise<Blob | null> =>
    new Promise((resolve) => {
      canvas.toBlob(resolve, type, quality)
    })

  return toBlob('image/webp', IMAGE_THUMBNAIL_QUALITY).then((blob) => {
    if (blob) return blob
    return toBlob('image/png').then((fallback) => {
      if (fallback) return fallback
      throw new Error('Thumbnail encoding failed')
    })
  })
}

export async function generateThumbnail(blob: Blob): Promise<Blob> {
  const drawable = await decodeDrawable(blob)
  try {
    const longestEdge = Math.max(drawable.width, drawable.height)
    if (longestEdge <= 0) throw new Error('Image has no dimensions')
    const scale = Math.min(1, IMAGE_THUMBNAIL_MAX_EDGE / longestEdge)
    const width = Math.max(1, Math.round(drawable.width * scale))
    const height = Math.max(1, Math.round(drawable.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('2D canvas is unavailable')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(drawable.source, 0, 0, width, height)
    return await encodeCanvas(canvas)
  } finally {
    drawable.release()
  }
}
