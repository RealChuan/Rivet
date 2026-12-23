import type { FileInfo } from '../types/index.js'
import {
  IMAGE_FORMAT_LABELS,
  IMAGE_PROTOCOL_HOST,
  IMAGE_PROTOCOL_SCHEME,
  VIEWABLE_IMAGE_MIME_TYPES,
} from '../constants/image.js'
import { FILE_TYPE } from '../constants/ui.js'

function extensionOf(name: string): string | undefined {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return undefined
  return name.slice(dot + 1).toLowerCase()
}

export function imageMimeTypeOf(name: string): string | undefined {
  const extension = extensionOf(name)
  if (!extension) return undefined
  return VIEWABLE_IMAGE_MIME_TYPES[extension]
}

export function isViewableImageName(name: string): boolean {
  return imageMimeTypeOf(name) !== undefined
}

export function isViewableImageFile(file: Pick<FileInfo, 'name' | 'type'>): boolean {
  return file.type === FILE_TYPE.FILE && isViewableImageName(file.name)
}

export function imageVersionOf(file: Pick<FileInfo, 'modifyTime' | 'size'>): string {
  return `${file.modifyTime}-${file.size}`
}

export function buildImageUrl(
  sessionId: string,
  file: Pick<FileInfo, 'absolutePath' | 'modifyTime' | 'size'>,
  attempt = 0,
): string {
  const params = new URLSearchParams({
    session: sessionId,
    path: file.absolutePath,
    v: imageVersionOf(file),
  })
  if (attempt > 0) params.set('r', String(attempt))
  return `${IMAGE_PROTOCOL_SCHEME}://${IMAGE_PROTOCOL_HOST}/?${params.toString()}`
}

export function imageFormatLabelOf(name: string): string | undefined {
  const mimeType = imageMimeTypeOf(name)
  if (!mimeType) return undefined
  const extension = extensionOf(name)
  return IMAGE_FORMAT_LABELS[mimeType] ?? extension?.toUpperCase()
}
