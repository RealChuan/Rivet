import type { PlayerId } from '@shared/constants/index.js'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig, PlayerOutputInfo, PlayerSettings } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { isPlayerSupportedForProtocol } from '@shared/utils/index.js'
import type { PlayerProcessExit, PlayerProcessHandle } from './launcher.js'
import type { PlayPresign, PlayerSessionContext } from './types.js'
import { ProviderError } from '../providers/errors.js'
import { sanitizeRemotePath } from '../utils/remote-path.js'
import { buildPlayAddress, formatPlayAddress } from './address.js'
import {
  createPlayerLogPath,
  createPlayerOutputReporter,
  PLAYER_QUICK_EXIT_WINDOW_MS,
  removePlayerLog,
  watchPlayerLog,
  type PlayerLogWatcher,
} from './output.js'
import { removePlayerPlaylist, writePlayerPlaylist } from './playlist.js'
import { getPlayerBackend } from './registry.js'

export interface PlayerSessionHandle {
  config: ConnectionConfig
  isClosing: boolean
  presign?: PlayPresign
}

export interface PlayerServiceDeps {
  getSession: (sessionId: string) => PlayerSessionHandle | undefined
  getCredentials: (sessionId: string) => Credentials | undefined
  getSettings: () => PlayerSettings
  tempDir: () => string
  launch: (executable: string, args: readonly string[]) => Promise<PlayerProcessHandle>
  notifyOutput: (info: PlayerOutputInfo) => void
}

export interface PlayerService {
  play(
    playerId: PlayerId,
    sessionId: string,
    paths: readonly string[],
    startPath: string,
  ): Promise<void>
  getPlayAddress(sessionId: string, path: string): Promise<string>
}

function resolveSession(
  deps: PlayerServiceDeps,
  sessionId: string,
): { session: PlayerSessionHandle; credentials: Credentials } {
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

export function createPlayerService(deps: PlayerServiceDeps): PlayerService {
  return {
    async play(playerId, sessionId, paths, startPath) {
      const settings = deps.getSettings()
      const playerSettings = settings[playerId]
      const executable = playerSettings.path.trim()
      if (executable.length === 0) {
        throw new ProviderError(
          ERROR_CODE.PLAYER_NOT_CONFIGURED,
          `${playerId} path is not configured`,
        )
      }

      const { session, credentials } = resolveSession(deps, sessionId)
      if (!isPlayerSupportedForProtocol(playerId, session.config.protocol)) {
        throw new ProviderError(
          ERROR_CODE.PLAYER_PROTOCOL_UNSUPPORTED,
          `${playerId} does not support ${session.config.protocol}`,
        )
      }
      const safeStartPath = sanitizeRemotePath(startPath)
      const safePaths = paths.map((path) => sanitizeRemotePath(path))
      const startIndex = safePaths.indexOf(safeStartPath)
      if (safePaths.length === 0 || startIndex < 0) {
        throw new ProviderError(ERROR_CODE.INVALID_CONFIG, 'Start file is not in playlist')
      }

      const context: PlayerSessionContext = { config: session.config, credentials }
      const addresses = await Promise.all(
        safePaths.map((path) => buildPlayAddress(context, path, session.presign)),
      )
      const backend = getPlayerBackend(playerId)
      const playlist = backend.buildPlaylist(addresses, startIndex)

      let playlistPath: string | undefined
      let logPath: string | undefined
      let watcher: PlayerLogWatcher | undefined
      let captureStopTimer: ReturnType<typeof setTimeout> | undefined
      try {
        const tempDir = deps.tempDir()
        if (backend.output === 'file') logPath = createPlayerLogPath(tempDir)
        playlistPath = await writePlayerPlaylist(tempDir, playlist.content)
        const args = backend.buildArgs({
          userArgs: playerSettings.args,
          addresses,
          playlistPath,
          startIndex,
          ...(logPath !== undefined ? { outputLogPath: logPath } : {}),
        })
        const reporter = createPlayerOutputReporter(playerId, deps.notifyOutput)
        const handle = await deps.launch(executable, args)
        if (backend.output === 'file' && logPath !== undefined) {
          watcher = watchPlayerLog(logPath, (chunk) => reporter.append(chunk))
          captureStopTimer = setTimeout(() => {
            captureStopTimer = undefined
            void watcher?.stop()
          }, PLAYER_QUICK_EXIT_WINDOW_MS + 1_000)
          captureStopTimer.unref()
        } else {
          handle.onOutput((chunk) => reporter.append(chunk))
        }
        const createdPlaylist = playlistPath
        const createdLog = logPath
        const createdWatcher = watcher
        handle.onExit((exit: PlayerProcessExit) => {
          if (captureStopTimer !== undefined) {
            clearTimeout(captureStopTimer)
            captureStopTimer = undefined
          }
          void (async () => {
            try {
              if (createdWatcher !== undefined) await createdWatcher.stop()
              reporter.finish(exit.exitCode)
            } finally {
              if (createdPlaylist !== undefined) await removePlayerPlaylist(createdPlaylist)
              if (createdLog !== undefined) await removePlayerLog(createdLog)
            }
          })()
        })
      } catch (error) {
        if (captureStopTimer !== undefined) clearTimeout(captureStopTimer)
        if (watcher !== undefined) await watcher.stop()
        if (playlistPath !== undefined) await removePlayerPlaylist(playlistPath)
        if (logPath !== undefined) await removePlayerLog(logPath)
        if (error instanceof ProviderError) throw error
        throw new ProviderError(ERROR_CODE.PLAYER_LAUNCH_FAILED, `Failed to launch ${playerId}`)
      }
    },

    async getPlayAddress(sessionId, path) {
      const { session, credentials } = resolveSession(deps, sessionId)
      const safePath = sanitizeRemotePath(path)
      const address = await buildPlayAddress(
        { config: session.config, credentials },
        safePath,
        session.presign,
      )
      return formatPlayAddress(address)
    },
  }
}
