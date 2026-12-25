import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/error-code.js'
import { err, ok } from '@shared/domain/result.js'
import { ImageCache, imageCacheKey } from '../protocol/image-cache.js'
import { ImageService, type ImageServiceOptions } from './image-service.js'

const FILE: FileInfo = {
  name: 'photo.png',
  type: 'file',
  size: 5,
  modifyTime: 100,
  absolutePath: '/photos/photo.png',
  isHidden: false,
}

const SESSION = { config: { id: 'conn-1' }, isClosing: false }

let rootDir: string
let cache: ImageCache

beforeEach(async () => {
  rootDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rivet-image-service-'))
  cache = new ImageCache(rootDir)
})

afterEach(async () => {
  await fs.promises.rm(rootDir, { recursive: true, force: true })
})

function createService(overrides: Partial<ImageServiceOptions> = {}) {
  const showSaveDialog = vi.fn<ImageServiceOptions['showSaveDialog']>(() =>
    Promise.resolve(ok({ canceled: false, filePath: path.join(rootDir, 'saved.png') })),
  )
  const service = new ImageService({
    cache,
    sessions: { get: (sessionId) => (sessionId === 's-1' ? SESSION : undefined) },
    showSaveDialog,
    copyFile: (from, to) => fs.promises.copyFile(from, to),
    rename: (from, to) => fs.promises.rename(from, to),
    unlink: (file) => fs.promises.unlink(file),
    tempPath: (target) => `${target}.rivet-download`,
    ...overrides,
  })
  return { service, showSaveDialog }
}

async function writeOriginal(cache: ImageCache, connectionId = 'conn-1'): Promise<string> {
  const key = imageCacheKey(connectionId, FILE.absolutePath, '100-5')
  const writer = await cache.prepareOriginalWrite(key)
  await writer.write(new Uint8Array([1, 2, 3, 4, 5]))
  await writer.commit()
  return key
}

describe('ImageService', () => {
  it('rejects unknown or closing sessions', async () => {
    const { service } = createService()
    await expect(service.setActive('missing', FILE)).rejects.toMatchObject({
      code: ERROR_CODE.SESSION_NOT_FOUND,
    })
    const closing = createService({
      sessions: { get: () => ({ config: { id: 'conn-1' }, isClosing: true }) },
    })
    await expect(closing.service.setActive('s-1', FILE)).rejects.toMatchObject({
      code: ERROR_CODE.SESSION_CLOSING,
    })
  })

  it('stores and reads thumbnails through the cache', async () => {
    const { service } = createService()
    expect(await service.getThumbnail('s-1', FILE)).toBeNull()
    await service.putThumbnail('s-1', FILE, new Uint8Array([5, 6]))
    expect(Array.from((await service.getThumbnail('s-1', FILE)) ?? [])).toEqual([5, 6])
  })

  it('ignores legacy thumbnail entries that predate the thumbnail spec marker', async () => {
    const { service } = createService()
    const legacyKey = imageCacheKey('conn-1', FILE.absolutePath, '100-5')
    await cache.putThumbnail(legacyKey, new Uint8Array([1]))
    expect(await service.getThumbnail('s-1', FILE)).toBeNull()

    await service.putThumbnail('s-1', FILE, new Uint8Array([2]))
    expect(Array.from((await service.getThumbnail('s-1', FILE)) ?? [])).toEqual([2])
  })

  it('reports whether the active image original is cached', async () => {
    const { service } = createService()
    expect(await service.setActive('s-1', FILE)).toEqual({ cached: false })

    await writeOriginal(cache)
    expect(await service.setActive('s-1', FILE)).toEqual({ cached: true })
    expect(await service.setActive('s-1', null)).toEqual({ cached: false })
  })

  it('fails save-as with IMAGE_CACHE_MISS when the original is not cached', async () => {
    const { service, showSaveDialog } = createService()
    await expect(service.saveAs('s-1', FILE)).rejects.toMatchObject({
      code: ERROR_CODE.IMAGE_CACHE_MISS,
    })
    expect(showSaveDialog).not.toHaveBeenCalled()
  })

  it('returns canceled without copying when the save dialog is canceled', async () => {
    const { service, showSaveDialog } = createService()
    showSaveDialog.mockResolvedValue(ok({ canceled: true }))
    await writeOriginal(cache)
    expect(await service.saveAs('s-1', FILE)).toEqual({ canceled: true })
    expect(showSaveDialog).toHaveBeenCalledWith({ defaultPath: 'photo.png' })
    expect(await fs.promises.readdir(rootDir)).not.toContain('saved.png')
  })

  it('copies the cached original atomically and removes the temp file', async () => {
    const { service } = createService()
    await writeOriginal(cache)
    const target = path.join(rootDir, 'saved.png')
    const result = await service.saveAs('s-1', FILE)

    expect(result).toEqual({ canceled: false, filePath: target })
    expect(Array.from(await fs.promises.readFile(target))).toEqual([1, 2, 3, 4, 5])
    expect(await fs.promises.readdir(rootDir)).not.toContain('saved.png.rivet-download')
  })

  it('cleans the temp file and maps failures to SAVE_ERROR', async () => {
    const { service } = createService({
      copyFile: async (_from, to) => {
        await fs.promises.writeFile(to, 'partial')
        throw new Error('disk full')
      },
    })
    await writeOriginal(cache)
    const target = path.join(rootDir, 'saved.png')
    await expect(service.saveAs('s-1', FILE)).rejects.toMatchObject({
      code: ERROR_CODE.SAVE_ERROR,
    })
    expect(await fs.promises.readdir(rootDir)).not.toContain('saved.png.rivet-download')
    expect(await fs.promises.readdir(rootDir)).not.toContain('saved.png')
    expect(target).toBeTruthy()
  })

  it('propagates save dialog failures', async () => {
    const { service } = createService({
      showSaveDialog: vi.fn(() =>
        Promise.resolve(err({ code: ERROR_CODE.DIALOG_ERROR, message: 'dialog failed' })),
      ),
    })
    await writeOriginal(cache)
    await expect(service.saveAs('s-1', FILE)).rejects.toMatchObject({
      code: ERROR_CODE.DIALOG_ERROR,
    })
  })
})
