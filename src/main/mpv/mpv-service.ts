import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig, PlayerSettings } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { ProviderError } from '../providers/errors.js'
import { sanitizeRemotePath } from '../utils/remote-path.js'
import { buildMpvAddress, formatMpvAddress, type MpvPresign } from './address.js'
import { buildMpvArgs, type MpvProcessHandle } from './launcher.js'
import { removeMpvPlaylist, writeMpvPlaylist } from './playlist.js'

export interface MpvSessionHandle {
  config: ConnectionConfig
  isClosing: boolean
  presign?: MpvPresign
}

export interface MpvServiceDeps {
  getSession: (sessionId: string) => MpvSessionHandle | undefined
  getCredentials: (sessionId: string) => Credentials | undefined
  getSettings: () => PlayerSettings
  tempDir: () => string
  launch: (executable: string, args: readonly string[]) => Promise<MpvProcessHandle>
}

export interface MpvService {
  play(sessionId: string, paths: readonly string[], startPath: string): Promise<void>
  getPlayAddress(sessionId: string, path: string): Promise<string>
}

function resolveSession(
  deps: MpvServiceDeps,
  sessionId: string,
): { session: MpvSessionHandle; credentials: Credentials } {
  const session = deps.getSession(sessionId)
  if (!session) {
    throw new ProviderError(ERROR_CODE.SESSION_NOT_FOUND, `Session not found: ${sessionId}`)
  }
  if (session.isClosing) {
    throw new ProviderError(ERROR_CODE.SESSION_CLOSING, `Session is closing: ${sessionId}`)
  }
  const credentials = deps.getCredentials(sessionId)
  if (!credentials) {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'Session credentials are unavailable')
  }
  return { session, credentials }
}

export function createMpvService(deps: MpvServiceDeps): MpvService {
  return {
    async play(sessionId, paths, startPath) {
      const settings = deps.getSettings()
      const executable = settings.mpvPath.trim()
      if (executable.length === 0) {
        throw new ProviderError(ERROR_CODE.MPV_NOT_CONFIGURED, 'mpv path is not configured')
      }

      const { session, credentials } = resolveSession(deps, sessionId)
      const safeStartPath = sanitizeRemotePath(startPath)
      const safePaths = paths.map((path) => sanitizeRemotePath(path))
      const startIndex = safePaths.indexOf(safeStartPath)
      if (safePaths.length === 0 || startIndex < 0) {
        throw new ProviderError(ERROR_CODE.INVALID_CONFIG, 'Start file is not in playlist')
      }

      const context = { config: session.config, credentials }
      const addresses = await Promise.all(
        safePaths.map((path) => buildMpvAddress(context, path, session.presign)),
      )
      const urls = addresses.map((address) => address.url)
      const extraArgs = Array.from(new Set(addresses.flatMap((address) => address.extraArgs)))

      let playlistPath: string | undefined
      try {
        playlistPath = await writeMpvPlaylist(deps.tempDir(), urls)
        const args = buildMpvArgs(settings.mpvArgs, extraArgs, playlistPath, startIndex)
        const handle = await deps.launch(executable, args)
        const createdPath = playlistPath
        handle.onExit(() => {
          void removeMpvPlaylist(createdPath)
        })
      } catch {
        if (playlistPath !== undefined) await removeMpvPlaylist(playlistPath)
        throw new ProviderError(ERROR_CODE.MPV_LAUNCH_FAILED, 'Failed to launch mpv')
      }
    },

    async getPlayAddress(sessionId, path) {
      const { session, credentials } = resolveSession(deps, sessionId)
      const safePath = sanitizeRemotePath(path)
      const address = await buildMpvAddress(
        { config: session.config, credentials },
        safePath,
        session.presign,
      )
      return formatMpvAddress(address)
    },
  }
}
