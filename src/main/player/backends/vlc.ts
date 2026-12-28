import type { ExternalPlayerBackend, PlayAddress, PlayAddressHint } from '../types.js'

/** 保证每次播放都是独立实例，退出事件与临时列表清理才可对应。 */
export const VLC_STRUCTURAL_ARGS = [
  '--no-one-instance',
  '--no-one-instance-when-started-from-file',
  '--playlist-autostart',
] as const

export function vlcHintArgs(hint: PlayAddressHint): string[] {
  switch (hint.kind) {
    case 'tls-verify':
    case 'sftp-verify':
      return []
    case 'smb-domain':
      return [`--smb-domain=${hint.domain}`]
    case 'sftp-private-key':
      return [`--sftp-privatekey=${hint.path}`]
  }
}

function vlcExtraArgs(addresses: readonly PlayAddress[]): string[] {
  return Array.from(new Set(addresses.flatMap((address) => address.hints.flatMap(vlcHintArgs))))
}

export function buildVlcArgs(
  userArgs: readonly string[],
  addresses: readonly PlayAddress[],
  playlistPath: string,
  outputLogPath?: string,
): string[] {
  return [
    ...userArgs,
    ...vlcExtraArgs(addresses),
    ...VLC_STRUCTURAL_ARGS,
    ...(outputLogPath !== undefined ? ['--file-logging', `--logfile=${outputLogPath}`] : []),
    playlistPath,
  ]
}

/** vlc 没有起始索引参数：把起始项移到第一位，其余项保持相对顺序。 */
export function buildVlcPlaylist(addresses: readonly PlayAddress[], startIndex: number): string {
  const start = addresses[startIndex]
  const ordered =
    start === undefined
      ? addresses
      : [start, ...addresses.filter((_address, index) => index !== startIndex)]
  return `${['#EXTM3U', ...ordered.map((address) => address.url)].join('\n')}\n`
}

export const vlcBackend: ExternalPlayerBackend = {
  id: 'vlc',
  output: 'file',

  buildPlaylist(addresses, startIndex) {
    return { content: buildVlcPlaylist(addresses, startIndex) }
  },

  buildArgs({ userArgs, addresses, playlistPath, outputLogPath }) {
    return buildVlcArgs(userArgs, addresses, playlistPath, outputLogPath)
  },
}
