import { protocol } from 'electron'
import { IMAGE_PROTOCOL_SCHEME } from '@shared/constants/image.js'
import { providerSessionRegistry } from '../providers/session-registry.js'
import { imageCache } from '../services/image-cache-instance.js'
import { logger } from '../utils/index.js'
import { createImageProtocolHandler } from './image-protocol.js'

export function registerImageSchemePrivileges(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: IMAGE_PROTOCOL_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ])
}

export function setupImageProtocol(): void {
  const handler = createImageProtocolHandler({
    cache: imageCache,
    getSession: (sessionId) => {
      const handle = providerSessionRegistry.get(sessionId)
      if (!handle) return undefined
      return {
        connectionId: handle.config.id,
        isClosing: () => handle.isClosing,
        openRead: (remotePath, opts) => handle.provider.openRead(remotePath, opts),
      }
    },
    onError: (message, error) => {
      const detail =
        error instanceof Error ? error.message : typeof error === 'string' ? error : undefined
      logger.warn(message, { error: detail })
    },
  })
  protocol.handle(IMAGE_PROTOCOL_SCHEME, (request) => handler(request))
}
