import { ERROR_CODE } from '@shared/constants/index.js'
import { sanitizePath } from '@shared/utils/index.js'
import { ProviderError } from '../providers/errors.js'

/** 校验并规范化远端路径；路径穿越统一收敛为 `PATH_TRAVERSAL`。 */
export function sanitizeRemotePath(path: string): string {
  try {
    return sanitizePath(path)
  } catch (error) {
    throw new ProviderError(
      ERROR_CODE.PATH_TRAVERSAL,
      error instanceof Error ? error.message : 'Path traversal detected',
    )
  }
}
