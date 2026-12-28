import type { PlayerId } from '@shared/constants/index.js'
import type { PlayerOutputInfo } from '@shared/types/index.js'
import { unwrap } from './result.js'

export const playerApi = {
  play: async (
    playerId: PlayerId,
    sessionId: string,
    paths: readonly string[],
    startPath: string,
  ): Promise<void> => {
    unwrap(await window.electronAPI.player.play(playerId, sessionId, [...paths], startPath))
  },
  getPlayAddress: async (sessionId: string, path: string): Promise<string> => {
    return unwrap(await window.electronAPI.player.getPlayAddress(sessionId, path))
  },
  onOutput: (callback: (info: PlayerOutputInfo) => void): (() => void) =>
    window.electronAPI.player.onOutput(callback),
}
