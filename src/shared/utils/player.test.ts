import { describe, expect, it } from 'vitest'
import type { PlayerSettings } from '@shared/types/index.js'
import { PROTOCOL } from '@shared/constants/index.js'
import { configuredPlayerIds, isPlayerSupportedForProtocol } from './player.js'

describe('player protocol support', () => {
  it.each([
    ['mpv', true, true, true, true],
    ['vlc', true, true, true, true],
    ['potplayer', false, false, true, true],
  ] as const)('declares supported protocols for %s', (playerId, sftp, smb, webdav, s3) => {
    expect(isPlayerSupportedForProtocol(playerId, PROTOCOL.SFTP)).toBe(sftp)
    expect(isPlayerSupportedForProtocol(playerId, PROTOCOL.SMB)).toBe(smb)
    expect(isPlayerSupportedForProtocol(playerId, PROTOCOL.WEBDAV)).toBe(webdav)
    expect(isPlayerSupportedForProtocol(playerId, PROTOCOL.S3)).toBe(s3)
  })

  it('filters configured players by platform and session protocol', () => {
    const settings: PlayerSettings = {
      mpv: { path: 'C:/mpv/mpv.exe', args: [] },
      vlc: { path: 'C:/vlc/vlc.exe', args: [] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] },
    }

    expect(configuredPlayerIds(settings, 'win32', PROTOCOL.SFTP)).toEqual(['mpv', 'vlc'])
    expect(configuredPlayerIds(settings, 'win32', PROTOCOL.SMB)).toEqual(['mpv', 'vlc'])
    expect(configuredPlayerIds(settings, 'win32', PROTOCOL.WEBDAV)).toEqual([
      'mpv',
      'vlc',
      'potplayer',
    ])
    expect(configuredPlayerIds(settings, 'darwin', PROTOCOL.WEBDAV)).toEqual(['mpv', 'vlc'])
  })
})
