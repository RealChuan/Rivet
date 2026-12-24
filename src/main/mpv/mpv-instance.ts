import { ERROR_CODE } from '@shared/constants/index.js'
import { ProviderError } from '../providers/errors.js'
import { sessionCredentials } from '../providers/session-credentials.js'
import { providerSessionRegistry } from '../providers/session-registry.js'
import { getPlayerSettings } from '../stores/index.js'
import { getTempDir } from '../utils/index.js'
import { launchMpv } from './launcher.js'
import { createMpvService } from './mpv-service.js'

export const mpvService = createMpvService({
  getSession: (sessionId) => {
    const handle = providerSessionRegistry.get(sessionId)
    if (!handle) return undefined
    return {
      config: handle.config,
      isClosing: handle.isClosing,
      presign: (path, options) =>
        handle.provider.presign?.(path, options) ??
        Promise.reject(new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'S3 presign is unavailable')),
    }
  },
  getCredentials: (sessionId) => sessionCredentials.get(sessionId),
  getSettings: () => getPlayerSettings(),
  tempDir: () => {
    const result = getTempDir()
    if (!result.success) {
      throw new ProviderError(result.error.code, result.error.message, result.error.detail)
    }
    return result.value
  },
  launch: (executable, args) => launchMpv(executable, args),
})
