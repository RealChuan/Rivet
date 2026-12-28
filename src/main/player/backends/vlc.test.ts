import { describe, expect, it } from 'vitest'
import type { PlayAddress } from '../types.js'
import { VLC_STRUCTURAL_ARGS, vlcBackend } from './vlc.js'

const sftpAddress: PlayAddress = {
  url: 'sftp://alice@sftp.example.com:22/a.mkv',
  hints: [
    { kind: 'sftp-verify', enabled: false },
    { kind: 'sftp-private-key', path: 'C:/keys/id_ed25519' },
  ],
}

const webdavInsecureAddress: PlayAddress = {
  url: 'https://u:p@dav.example.com:8443/a.mkv',
  hints: [{ kind: 'tls-verify', enabled: false }],
}

describe('vlc backend', () => {
  it('hoists the start item to the front of the playlist', () => {
    const addresses: PlayAddress[] = [
      { url: 'https://h/a.mp4', hints: [] },
      { url: 'https://h/b.mp4', hints: [] },
      { url: 'https://h/c.mp4', hints: [] },
    ]
    expect(vlcBackend.buildPlaylist(addresses, 1).content).toBe(
      '#EXTM3U\nhttps://h/b.mp4\nhttps://h/a.mp4\nhttps://h/c.mp4\n',
    )
  })

  it('keeps playlist URLs untouched without re-encoding paths', () => {
    const url =
      'sftp://root:yutech.123@10.1.1.108:22/volume1/stress/The Lord of the Rings 爱乐之城.mp4'
    expect(vlcBackend.buildPlaylist([{ url, hints: [] }], 0).content).toBe(`#EXTM3U\n${url}\n`)
  })

  it('builds args with user args, hint args and structural flags before the playlist', () => {
    const smbAddress: PlayAddress = {
      url: 'smb://bob:pw@nas/Share/a.mkv',
      hints: [{ kind: 'smb-domain', domain: 'WORKGROUP' }],
    }
    expect(
      vlcBackend.buildArgs({
        userArgs: ['--no-video-title-show'],
        addresses: [smbAddress],
        playlistPath: '/tmp/list.m3u',
        startIndex: 0,
      }),
    ).toEqual([
      '--no-video-title-show',
      '--smb-domain=WORKGROUP',
      ...VLC_STRUCTURAL_ARGS,
      '/tmp/list.m3u',
    ])
  })

  it('adds vlc file logging arguments when an output log path is provided', () => {
    expect(
      vlcBackend.buildArgs({
        userArgs: ['--no-video-title-show'],
        addresses: [{ url: 'https://h/a.mp4', hints: [] }],
        playlistPath: '/tmp/list.m3u',
        startIndex: 0,
        outputLogPath: '/tmp/vlc.log',
      }),
    ).toEqual([
      '--no-video-title-show',
      ...VLC_STRUCTURAL_ARGS,
      '--file-logging',
      '--logfile=/tmp/vlc.log',
      '/tmp/list.m3u',
    ])
  })

  it('maps the SFTP private key hint and leaves other hints to vlc itself', () => {
    expect(
      vlcBackend.buildArgs({
        userArgs: [],
        addresses: [sftpAddress],
        playlistPath: '/tmp/list.m3u',
        startIndex: 0,
      }),
    ).toEqual(['--sftp-privatekey=C:/keys/id_ed25519', ...VLC_STRUCTURAL_ARGS, '/tmp/list.m3u'])

    expect(
      vlcBackend.buildArgs({
        userArgs: [],
        addresses: [webdavInsecureAddress],
        playlistPath: '/tmp/list.m3u',
        startIndex: 0,
      }),
    ).toEqual([...VLC_STRUCTURAL_ARGS, '/tmp/list.m3u'])
  })
})
