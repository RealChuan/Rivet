import { ERROR_CODE } from '@shared/constants/index.js'
import { EVENT_CHANNEL } from '@shared/contract/events.contract.js'
import { sendToMainWindow } from '../app/main-window.js'
import { ProviderError } from '../providers/errors.js'
import { sessionCredentials } from '../providers/session-credentials.js'
import { providerSessionRegistry } from '../providers/session-registry.js'
import { getPlayerSettings } from '../stores/index.js'
import { getTempDir } from '../utils/index.js'
import { launchPlayer } from './launcher.js'
import { createPlayerService } from './player-service.js'

export const playerService = createPlayerService({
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
  launch: (executable, args) => launchPlayer(executable, args),
  notifyOutput: (info) => sendToMainWindow(EVENT_CHANNEL.PLAYER_OUTPUT, info),
})
