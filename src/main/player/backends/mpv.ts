import type { ExternalPlayerBackend, PlayAddress, PlayAddressHint } from '../types.js'

export function buildMpvArgs(
  userArgs: readonly string[],
  extraArgs: readonly string[],
  playlistPath: string,
  startIndex: number,
): string[] {
  return [
    ...userArgs,
    ...extraArgs,
    '--{',
    `--playlist=${playlistPath}`,
    '--load-unsafe-playlists',
    '--}',
    `--playlist-start=${startIndex}`,
  ]
}

export function mpvHintArgs(hint: PlayAddressHint): string[] {
  switch (hint.kind) {
    case 'tls-verify':
      return hint.enabled ? [] : ['--tls-verify=no']
    case 'sftp-verify':
      return hint.enabled ? [] : ['--stream-lavf-o-append=verify=0']
    case 'smb-domain':
      return [`--stream-lavf-o-append=workgroup=${hint.domain}`]
    case 'sftp-private-key':
      return [`--stream-lavf-o-append=private_key=${hint.path}`]
  }
}

function mpvExtraArgs(addresses: readonly PlayAddress[]): string[] {
  return Array.from(new Set(addresses.flatMap((address) => address.hints.flatMap(mpvHintArgs))))
}

export const mpvBackend: ExternalPlayerBackend = {
  id: 'mpv',
  output: 'stdio',

  buildPlaylist(addresses) {
    return {
      content:
        addresses.length === 0 ? '' : `${addresses.map((address) => address.url).join('\n')}\n`,
    }
  },

  buildArgs({ userArgs, addresses, playlistPath, startIndex }) {
    return buildMpvArgs(userArgs, mpvExtraArgs(addresses), playlistPath, startIndex)
  },
}
