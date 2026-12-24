import { unwrap } from './result.js'

export const mpvApi = {
  play: async (sessionId: string, paths: readonly string[], startPath: string): Promise<void> => {
    unwrap(await window.electronAPI.mpv.play(sessionId, [...paths], startPath))
  },
  getPlayAddress: async (sessionId: string, path: string): Promise<string> => {
    return unwrap(await window.electronAPI.mpv.getPlayAddress(sessionId, path))
  },
}
