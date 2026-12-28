import { ERROR_CODE } from '@shared/constants/index.js'
import { createErrorInfo, err, ok, type ErrorInfo, type Result } from '@shared/types/index.js'
import { clearLogCache, getLogCacheSize } from '../utils/log-files.js'
import { imageCache } from './image-cache-instance.js'

function cacheFailure(message: string, error: unknown): ErrorInfo {
  return createErrorInfo(ERROR_CODE.PATH_ERROR, message, String(error))
}

/** 设置页维护区展示的缓存总量：图片（原图 + 缩略图）与日志缓存之和。 */
export async function getCacheSize(): Promise<Result<number, ErrorInfo>> {
  const logs = getLogCacheSize()
  if (!logs.success) return logs
  try {
    return ok(logs.value + (await imageCache.getSize()))
  } catch (error) {
    return err(cacheFailure('Failed to measure cache size', error))
  }
}

/** 清除全部本地缓存（图片原图、缩略图与旧日志），返回实际释放字节。 */
export async function clearCache(): Promise<Result<number, ErrorInfo>> {
  const logs = clearLogCache()
  if (!logs.success) return logs
  try {
    return ok(logs.value + (await imageCache.clear()))
  } catch (error) {
    return err(cacheFailure('Failed to clear cache', error))
  }
}
