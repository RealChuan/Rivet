import type { ExternalPlayerBackend } from '../types.js'
import { buildM3uPlaylist } from '../playlist.js'

/** 保证每次播放都是独立实例，退出事件与临时列表清理才可对应。 */
export const POTPLAYER_STRUCTURAL_ARGS = ['/new'] as const

/** PotPlayer 命令行按“文件/播放列表在前、参数在后”的顺序解析。 */
export function buildPotplayerArgs(userArgs: readonly string[], playlistPath: string): string[] {
  return [playlistPath, ...userArgs, ...POTPLAYER_STRUCTURAL_ARGS]
}

export const potplayerBackend: ExternalPlayerBackend = {
  id: 'potplayer',
  output: 'stdio',

  buildPlaylist(addresses, startIndex) {
    return { content: buildM3uPlaylist(addresses, startIndex) }
  },

  buildArgs({ userArgs, playlistPath }) {
    return buildPotplayerArgs(userArgs, playlistPath)
  },
}
