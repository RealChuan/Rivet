import fs from 'node:fs'
import type { FileInfo } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/error-code.js'
import { IMAGE_THUMBNAIL_CACHE_SPEC } from '@shared/constants/image.js'
import { imageVersionOf } from '@shared/utils/index.js'
import { imageCacheKey, type ImageCache } from '../protocol/image-cache.js'
import { ProviderError } from '../providers/errors.js'
import { providerSessionRegistry } from '../providers/session-registry.js'
import { showSaveDialog } from '../utils/dialog.js'
import { localTempPath } from '../utils/temp-path.js'
import { imageCache } from './image-cache-instance.js'

export interface ImageServiceSession {
  readonly config: { readonly id: string }
  readonly isClosing: boolean
}

export interface ImageServiceOptions {
  cache: ImageCache
  sessions: { get: (sessionId: string) => ImageServiceSession | undefined }
  showSaveDialog: typeof showSaveDialog
  copyFile: (from: string, to: string) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  unlink: (file: string) => Promise<void>
  tempPath: (target: string) => string
}

export interface SaveImageResult {
  canceled: boolean
  filePath?: string
}

export class ImageService {
  private readonly options: ImageServiceOptions

  constructor(options: ImageServiceOptions) {
    this.options = options
  }

  private resolveSession(sessionId: string): ImageServiceSession {
    const handle = this.options.sessions.get(sessionId)
    if (!handle) {
      throw new ProviderError(ERROR_CODE.SESSION_NOT_FOUND, `Session not found: ${sessionId}`)
    }
    if (handle.isClosing) {
      throw new ProviderError(ERROR_CODE.SESSION_CLOSING, `Session is closing: ${sessionId}`)
    }
    return handle
  }

  private resolveKey(sessionId: string, file: FileInfo): string {
    const handle = this.resolveSession(sessionId)
    return imageCacheKey(handle.config.id, file.absolutePath, imageVersionOf(file))
  }

  /** 缩略图单独带规格标记，避免规格升级后继续命中旧尺寸缓存。 */
  private resolveThumbnailKey(sessionId: string, file: FileInfo): string {
    const handle = this.resolveSession(sessionId)
    return imageCacheKey(
      handle.config.id,
      file.absolutePath,
      `${imageVersionOf(file)}:thumb:${IMAGE_THUMBNAIL_CACHE_SPEC}`,
    )
  }

  async getThumbnail(sessionId: string, file: FileInfo): Promise<Uint8Array | null> {
    const key = this.resolveThumbnailKey(sessionId, file)
    return this.options.cache.getThumbnail(key)
  }

  async putThumbnail(sessionId: string, file: FileInfo, data: Uint8Array): Promise<void> {
    const key = this.resolveThumbnailKey(sessionId, file)
    await this.options.cache.putThumbnail(key, data)
  }

  async setActive(sessionId: string, file: FileInfo | null): Promise<{ cached: boolean }> {
    if (!file) return { cached: false }
    const key = this.resolveKey(sessionId, file)
    const cachedPath = await this.options.cache.findOriginal(key)
    return { cached: cachedPath !== null }
  }

  async saveAs(sessionId: string, file: FileInfo): Promise<SaveImageResult> {
    const key = this.resolveKey(sessionId, file)
    const cachedPath = await this.options.cache.findOriginal(key)
    if (!cachedPath) {
      throw new ProviderError(
        ERROR_CODE.IMAGE_CACHE_MISS,
        `Image cache missing: ${file.absolutePath}`,
      )
    }

    const dialogResult = await this.options.showSaveDialog({ defaultPath: file.name })
    if (!dialogResult.success) {
      throw new ProviderError(dialogResult.error.code, dialogResult.error.message)
    }
    const dialogValue = dialogResult.value
    if (!dialogValue || dialogValue.canceled || !dialogValue.filePath) {
      return { canceled: true }
    }

    const target = dialogValue.filePath
    const tempPath = this.options.tempPath(target)
    try {
      await this.options.copyFile(cachedPath, tempPath)
      await this.options.rename(tempPath, target)
    } catch (error) {
      await this.options.unlink(tempPath).catch(() => undefined)
      throw new ProviderError(
        ERROR_CODE.SAVE_ERROR,
        error instanceof Error ? error.message : String(error),
      )
    }
    return { canceled: false, filePath: target }
  }
}

export const imageService = new ImageService({
  cache: imageCache,
  sessions: providerSessionRegistry,
  showSaveDialog,
  copyFile: (from, to) => fs.promises.copyFile(from, to),
  rename: (from, to) => fs.promises.rename(from, to),
  unlink: (file) => fs.promises.unlink(file),
  tempPath: localTempPath,
})
