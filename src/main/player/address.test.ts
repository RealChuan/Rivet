import { describe, expect, it, vi } from 'vitest'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import type { PlayerSessionContext } from './types.js'
import { buildPlayAddress, formatPlayAddress } from './address.js'

function makeContext(
  config: Partial<ConnectionConfig>,
  credentials: Credentials,
): PlayerSessionContext {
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

describe('direct play address builder', () => {
  it('builds WebDAV URL with encoded basePath, path, credentials and optional TLS hint', async () => {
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

    await expect(buildPlayAddress(context, '/Movies/2024 clip.mp4')).resolves.toEqual({
      url: 'https://u:p%40ss%3Aword@dav.example.com:8443/dav root/Movies/2024 clip.mp4',
      hints: [{ kind: 'tls-verify', enabled: false }],
    })

    const verified = await buildPlayAddress(
      { ...context, config: { ...context.config, rejectUnauthorized: true } },
      '/Movies/100% done/a.mp4',
    )
    expect(verified).toEqual({
      url: 'https://u:p%40ss%3Aword@dav.example.com:8443/dav root/Movies/100% done/a.mp4',
      hints: [],
    })
  })

  it('does not emit a TLS hint for plain HTTP WebDAV even when certificate checks are disabled', async () => {
    const context = makeContext(
      {
        protocol: 'webdav',
        host: 'dav.example.com',
        port: 8080,
        username: 'u',
        scheme: 'http',
        basePath: '/dav',
        rejectUnauthorized: false,
      },
      { kind: 'password', username: 'u', password: 'p' },
    )

    await expect(buildPlayAddress(context, '/Movies/2024 clip.mp4')).resolves.toEqual({
      url: 'http://u:p@dav.example.com:8080/dav/Movies/2024 clip.mp4',
      hints: [],
    })
  })

  it('formats IPv6 hosts and keeps raw paths', async () => {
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

    await expect(buildPlayAddress(context, '/100% done/a.mp4')).resolves.toEqual({
      url: 'https://u:pw@[fe80::1]:443/100% done/a.mp4',
      hints: [],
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

    await expect(buildPlayAddress(context, '/home/100% 完成/电影 #1.mkv')).resolves.toEqual({
      url: 'sftp://alice:p@ss@sftp.example.com:2222/home/100% 完成/电影 #1.mkv',
      hints: [{ kind: 'sftp-verify', enabled: false }],
    })
  })

  it('adds an SFTP private key hint while keeping passphrase in the URL', async () => {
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

    await expect(buildPlayAddress(context, '/home/movie.mkv')).resolves.toEqual({
      url: 'sftp://alice:secret@sftp.example.com:22/home/movie.mkv',
      hints: [
        { kind: 'sftp-verify', enabled: false },
        { kind: 'sftp-private-key', path: 'C:/keys/id, ed25519' },
      ],
    })
  })

  it('rejects SFTP private key without key path and agent URLs work', async () => {
    const missing = makeContext(
      { protocol: 'sftp' },
      { kind: 'privateKey', username: 'alice', privateKeyPath: '' },
    )
    await expect(buildPlayAddress(missing, '/home/movie.mkv')).rejects.toMatchObject({
      code: ERROR_CODE.INVALID_CONFIG,
    })

    const agent = makeContext(
      { protocol: 'sftp', host: 'sftp.example.com', port: 22, username: 'alice' },
      { kind: 'agent', username: 'alice' },
    )
    await expect(buildPlayAddress(agent, '/home/movie.mkv')).resolves.toEqual({
      url: 'sftp://alice@sftp.example.com:22/home/movie.mkv',
      hints: [{ kind: 'sftp-verify', enabled: false }],
    })
  })

  it('builds SMB URL with encoded share/path and domain hint', async () => {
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

    await expect(buildPlayAddress(context, '/Show/EP 1.mkv')).resolves.toEqual({
      url: 'smb://bob:pw@nas.local/Media Share/Show/EP 1.mkv',
      hints: [{ kind: 'smb-domain', domain: 'WORKGROUP' }],
    })

    const noDomain = await buildPlayAddress(
      { ...context, config: { ...context.config, domain: undefined } },
      '/Show/EP 1.mkv',
    )
    expect(noDomain.hints).toEqual([])
  })

  it('rejects SMB without share and protocol/credential mismatches', async () => {
    const smb = makeContext(
      { protocol: 'smb', username: 'bob' },
      { kind: 'password', username: 'bob', password: 'pw' },
    )
    await expect(buildPlayAddress(smb, '/a.mkv')).rejects.toMatchObject({
      code: ERROR_CODE.INVALID_CONFIG,
    })

    const mismatch = makeContext(
      { protocol: 'webdav', scheme: 'https' },
      { kind: 'agent', username: 'alice' },
    )
    await expect(buildPlayAddress(mismatch, '/a.mkv')).rejects.toMatchObject({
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

    await expect(buildPlayAddress(context, '/bucket/movie.mp4', presign)).resolves.toEqual({
      url: 'https://s3.example/bucket/movie.mp4?X-Amz-Signature=abc',
      hints: [],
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
    await expect(buildPlayAddress(s3, '/bucket/movie.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.NOT_SUPPORTED,
    })

    const webdav = makeContext(
      { protocol: 'webdav', scheme: 'https', host: 'dav.example.com' },
      passwordCredentials,
    )
    await expect(buildPlayAddress(webdav, '/..%2fsecret')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
  })

  it('formats copyable playback address with URL first and hint comments after', () => {
    expect(
      formatPlayAddress({
        url: 'sftp://u@h/a.mkv',
        hints: [
          { kind: 'sftp-verify', enabled: false },
          { kind: 'sftp-private-key', path: 'C:/key' },
          { kind: 'smb-domain', domain: 'WORKGROUP' },
          { kind: 'tls-verify', enabled: false },
        ],
      }),
    ).toBe(
      [
        'sftp://u@h/a.mkv',
        '# sftp-verify=false',
        '# sftp-private-key=C:/key',
        '# smb-domain=WORKGROUP',
        '# tls-verify=false',
      ].join('\n'),
    )
    expect(formatPlayAddress({ url: 'https://h/a.mp4', hints: [] })).toBe('https://h/a.mp4')
  })
})
