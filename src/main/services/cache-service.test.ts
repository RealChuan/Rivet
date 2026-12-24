import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_CODE } from '@shared/constants/index.js'
import { createErrorInfo, err, ok } from '@shared/types/index.js'
import { clearCache, getCacheSize } from './cache-service.js'

const mocks = vi.hoisted(() => ({
  getLogCacheSize: vi.fn(),
  clearLogCache: vi.fn(),
  getImageCacheSize: vi.fn(),
  clearImageCache: vi.fn(),
}))

vi.mock('../utils/log-files.js', () => ({
  getLogCacheSize: mocks.getLogCacheSize,
  clearLogCache: mocks.clearLogCache,
}))

vi.mock('./image-cache-instance.js', () => ({
  imageCache: {
    getSize: mocks.getImageCacheSize,
    clear: mocks.clearImageCache,
  },
}))

beforeEach(() => {
  mocks.getLogCacheSize.mockReturnValue(ok(100))
  mocks.clearLogCache.mockReturnValue(ok(50))
  mocks.getImageCacheSize.mockResolvedValue(200)
  mocks.clearImageCache.mockResolvedValue(150)
})

describe('cache-service', () => {
  it('sums log and image cache sizes', async () => {
    expect(await getCacheSize()).toEqual(ok(300))
    expect(await clearCache()).toEqual(ok(200))
    expect(mocks.clearImageCache).toHaveBeenCalledTimes(1)
  })

  it('propagates log cache errors and image cache failures', async () => {
    const error = createErrorInfo(ERROR_CODE.PATH_ERROR, 'logs failed')
    mocks.getLogCacheSize.mockReturnValue(err(error))
    expect(await getCacheSize()).toEqual(err(error))

    mocks.clearImageCache.mockRejectedValue(new Error('disk busy'))
    const result = await clearCache()
    expect(result.success).toBe(false)
  })
})
