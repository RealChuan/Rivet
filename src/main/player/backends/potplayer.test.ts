import { describe, expect, it } from 'vitest'
import type { PlayAddress } from '../types.js'
import { potplayerBackend } from './potplayer.js'

const addressWithHints: PlayAddress = {
  url: 'sftp://alice@sftp.example.com:22/a.mkv',
  hints: [
    { kind: 'tls-verify', enabled: false },
    { kind: 'sftp-verify', enabled: false },
    { kind: 'smb-domain', domain: 'WORKGROUP' },
    { kind: 'sftp-private-key', path: 'C:/keys/id_ed25519' },
  ],
}

describe('potplayer backend', () => {
  it('captures output through stdio', () => {
    expect(potplayerBackend.id).toBe('potplayer')
    expect(potplayerBackend.output).toBe('stdio')
  })

  it('hoists the start item to the front of the playlist', () => {
    const addresses: PlayAddress[] = [
      { url: 'https://h/a.mp4', hints: [] },
      { url: 'https://h/b.mp4', hints: [] },
      { url: 'https://h/c.mp4', hints: [] },
    ]
    expect(potplayerBackend.buildPlaylist(addresses, 1).content).toBe(
      '#EXTM3U\nhttps://h/b.mp4\nhttps://h/a.mp4\nhttps://h/c.mp4\n',
    )
  })

  it('passes the playlist first, then user args, and forces a new instance', () => {
    expect(
      potplayerBackend.buildArgs({
        userArgs: ['/volume=80'],
        addresses: [addressWithHints],
        playlistPath: 'C:/Temp/list.m3u',
        startIndex: 0,
      }),
    ).toEqual(['C:/Temp/list.m3u', '/volume=80', '/new'])
  })
})
