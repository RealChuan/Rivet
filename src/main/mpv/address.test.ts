import { describe, expect, it, vi } from 'vitest'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { buildMpvAddress, formatMpvAddress, type MpvSessionContext } from './address.js'

function makeContext(
  config: Partial<ConnectionConfig>,
  credentials: Credentials,
): MpvSessionContext {
  return {
    config: {
      id: 'c1',
      name: 'server',
      protocol: 'sftp',
      host: 'example.com',
      port: 22,
      username: 'user',
      ...config,
    },
    credentials,
  }
}

const passwordCredentials: Credentials = {
  kind: 'password',
  username: 'user',
  password: 'pass',
}

describe('mpv direct address builder', () => {
  it('builds WebDAV URL with encoded basePath, path, credentials and optional TLS override', async () => {
    const context = makeContext(
      {
        protocol: 'webdav',
        host: 'dav.example.com',
        port: 8443,
        username: 'u',
        scheme: 'https',
        basePath: '/dav root',
        rejectUnauthorized: false,
      },
      { kind: 'password', username: 'u', password: 'p@ss:word' },
    )

    await expect(buildMpvAddress(context, '/Movies/2024 clip.mp4')).resolves.toEqual({
      url: 'https://u:p%40ss%3Aword@dav.example.com:8443/dav root/Movies/2024 clip.mp4',
      extraArgs: ['--tls-verify=no'],
    })

    const verified = await buildMpvAddress(
      { ...context, config: { ...context.config, rejectUnauthorized: true } },
      '/Movies/100% done/a.mp4',
    )
    expect(verified).toEqual({
      url: 'https://u:p%40ss%3Aword@dav.example.com:8443/dav root/Movies/100% done/a.mp4',
      extraArgs: [],
    })
  })

  it('formats IPv6 hosts and encodes path segments once', async () => {
    const context = makeContext(
      {
        protocol: 'webdav',
        host: 'fe80::1',
        port: 443,
        username: 'u',
        scheme: 'https',
        basePath: '/',
      },
      { kind: 'password', username: 'u', password: 'pw' },
    )

    await expect(buildMpvAddress(context, '/100% done/a.mp4')).resolves.toEqual({
      url: 'https://u:pw@[fe80::1]:443/100% done/a.mp4',
      extraArgs: [],
    })
  })

  it('keeps raw SFTP paths and credentials without percent-encoding', async () => {
    const context = makeContext(
      {
        protocol: 'sftp',
        host: 'sftp.example.com',
        port: 2222,
        username: 'alice',
      },
      { kind: 'password', username: 'alice', password: 'p@ss' },
    )

    await expect(buildMpvAddress(context, '/home/100% 完成/电影 #1.mkv')).resolves.toEqual({
      url: 'sftp://alice:p@ss@sftp.example.com:2222/home/100% 完成/电影 #1.mkv',
      extraArgs: ['--stream-lavf-o-append=verify=0'],
    })
  })

  it('builds SFTP private key URLs with passphrase and raw key path', async () => {
    const context = makeContext(
      {
        protocol: 'sftp',
        host: 'sftp.example.com',
        port: 22,
        username: 'alice',
      },
      {
        kind: 'privateKey',
        username: 'alice',
        privateKeyPath: 'C:/keys/id, ed25519',
        passphrase: 'secret',
      },
    )

    await expect(buildMpvAddress(context, '/home/movie.mkv')).resolves.toEqual({
      url: 'sftp://alice:secret@sftp.example.com:22/home/movie.mkv',
      extraArgs: [
        '--stream-lavf-o-append=verify=0',
        '--stream-lavf-o-append=private_key=C:/keys/id, ed25519',
      ],
    })

    const noPassphrase = await buildMpvAddress(
      {
        ...context,
        credentials: {
          kind: 'privateKey',
          username: 'alice',
          privateKeyPath: 'C:/keys/id_ed25519',
        },
      },
      '/home/movie.mkv',
    )
    expect(noPassphrase.url).toBe('sftp://alice@sftp.example.com:22/home/movie.mkv')
  })

  it('rejects SFTP private key without key path', async () => {
    const context = makeContext(
      { protocol: 'sftp' },
      { kind: 'privateKey', username: 'alice', privateKeyPath: '' },
    )

    await expect(buildMpvAddress(context, '/home/movie.mkv')).rejects.toMatchObject({
      code: ERROR_CODE.INVALID_CONFIG,
    })
  })

  it('builds SFTP agent URLs without a password', async () => {
    const context = makeContext(
      { protocol: 'sftp', host: 'sftp.example.com', port: 22, username: 'alice' },
      { kind: 'agent', username: 'alice' },
    )

    await expect(buildMpvAddress(context, '/home/movie.mkv')).resolves.toEqual({
      url: 'sftp://alice@sftp.example.com:22/home/movie.mkv',
      extraArgs: ['--stream-lavf-o-append=verify=0'],
    })
  })

  it('builds SMB URL with encoded share/path and workgroup extra arg', async () => {
    const context = makeContext(
      {
        protocol: 'smb',
        host: 'nas.local',
        port: 445,
        username: 'bob',
        share: 'Media Share',
        domain: 'WORKGROUP',
      },
      { kind: 'password', username: 'bob', password: 'pw' },
    )

    await expect(buildMpvAddress(context, '/Show/EP 1.mkv')).resolves.toEqual({
      url: 'smb://bob:pw@nas.local/Media Share/Show/EP 1.mkv',
      extraArgs: ['--stream-lavf-o-append=workgroup=WORKGROUP'],
    })

    const noDomain = await buildMpvAddress(
      { ...context, config: { ...context.config, domain: undefined } },
      '/Show/EP 1.mkv',
    )
    expect(noDomain.extraArgs).toEqual([])
  })

  it('rejects SMB without share and protocol/credential mismatches', async () => {
    const smb = makeContext(
      { protocol: 'smb', username: 'bob' },
      { kind: 'password', username: 'bob', password: 'pw' },
    )
    await expect(buildMpvAddress(smb, '/a.mkv')).rejects.toMatchObject({
      code: ERROR_CODE.INVALID_CONFIG,
    })

    const mismatch = makeContext(
      { protocol: 'webdav', scheme: 'https' },
      { kind: 'agent', username: 'alice' },
    )
    await expect(buildMpvAddress(mismatch, '/a.mkv')).rejects.toMatchObject({
      code: ERROR_CODE.AUTH_ERROR,
    })
  })

  it('builds S3 presigned URLs with seven day expiry', async () => {
    const presign = vi.fn(() =>
      Promise.resolve('https://s3.example/bucket/movie.mp4?X-Amz-Signature=abc'),
    )
    const context = makeContext(
      { protocol: 's3', host: 's3.example', port: 443, username: 'ACCESS' },
      { kind: 'accessKey', accessKeyId: 'ACCESS', secretAccessKey: 'SECRET' },
    )

    await expect(buildMpvAddress(context, '/bucket/movie.mp4', presign)).resolves.toEqual({
      url: 'https://s3.example/bucket/movie.mp4?X-Amz-Signature=abc',
      extraArgs: [],
    })
    expect(presign).toHaveBeenCalledWith('/bucket/movie.mp4', {
      expiresInSeconds: 7 * 24 * 60 * 60,
    })
  })

  it('rejects S3 without presign and rejects traversal paths', async () => {
    const s3 = makeContext(
      { protocol: 's3', host: 's3.example' },
      { kind: 'accessKey', accessKeyId: 'ACCESS', secretAccessKey: 'SECRET' },
    )
    await expect(buildMpvAddress(s3, '/bucket/movie.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.NOT_SUPPORTED,
    })

    const webdav = makeContext(
      { protocol: 'webdav', scheme: 'https', host: 'dav.example.com' },
      passwordCredentials,
    )
    await expect(buildMpvAddress(webdav, '/..%2fsecret')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
  })

  it('formats copyable playback address with extra args on following lines', () => {
    expect(formatMpvAddress({ url: 'sftp://u@h/a.mkv', extraArgs: ['--a', '--b'] })).toBe(
      'sftp://u@h/a.mkv\n--a\n--b',
    )
    expect(formatMpvAddress({ url: 'https://h/a.mp4', extraArgs: [] })).toBe('https://h/a.mp4')
  })
})
