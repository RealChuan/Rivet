import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig, PlayerSettings } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { formatMpvAddress } from './address.js'
import { createMpvService, type MpvServiceDeps } from './mpv-service.js'

const s3Config: ConnectionConfig = {
  id: 'c1',
  name: 's3',
  protocol: 's3',
  host: 's3.example',
  port: 443,
  username: 'ACCESS',
}

const s3Credentials: Credentials = {
  kind: 'accessKey',
  accessKeyId: 'ACCESS',
  secretAccessKey: 'SECRET',
}

const sftpConfig: ConnectionConfig = {
  id: 'c2',
  name: 'sftp',
  protocol: 'sftp',
  host: 'sftp.example.com',
  port: 22,
  username: 'alice',
}

const privateKeyCredentials: Credentials = {
  kind: 'privateKey',
  username: 'alice',
  privateKeyPath: 'C:/keys/id, ed25519',
  passphrase: 'secret',
}

function settings(overrides: Partial<PlayerSettings> = {}): PlayerSettings {
  return { mpvPath: 'C:/mpv/mpv.exe', mpvArgs: [], ...overrides }
}

async function waitForMissing(filePath: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      await access(filePath)
      await new Promise((resolve) => setTimeout(resolve, 5))
    } catch {
      return
    }
  }
  throw new Error(`Expected file to be removed: ${filePath}`)
}

describe('mpv service', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'rivet-mpv-service-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  function makeDeps(overrides: Partial<MpvServiceDeps> = {}): MpvServiceDeps {
    const presign = vi.fn((path: string) => Promise.resolve(`https://s3.example${path}?signed=1`))
    return {
      getSession: () => ({ config: s3Config, isClosing: false, presign }),
      getCredentials: () => s3Credentials,
      getSettings: () => settings({ mpvArgs: ['--hwdec=auto-safe'] }),
      tempDir: () => tempDir,
      launch: vi.fn(() => Promise.resolve({ onExit: vi.fn() })),
      ...overrides,
    }
  }

  it('rejects playback when mpv path is not configured', async () => {
    const launch = vi.fn(() => Promise.resolve({ onExit: vi.fn() }))
    const service = createMpvService(
      makeDeps({ getSettings: () => ({ mpvPath: '   ', mpvArgs: [] }), launch }),
    )

    await expect(service.play('s1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.MPV_NOT_CONFIGURED,
    })
    expect(launch).not.toHaveBeenCalled()
  })

  it('maps session, closing and credential failures to existing error codes', async () => {
    const missingSession = createMpvService(makeDeps({ getSession: () => undefined }))
    await expect(missingSession.play('s1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.SESSION_NOT_FOUND,
    })

    const closingSession = createMpvService(
      makeDeps({ getSession: () => ({ config: s3Config, isClosing: true }) }),
    )
    await expect(closingSession.getPlayAddress('s1', '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.SESSION_CLOSING,
    })

    const noCredentials = createMpvService(makeDeps({ getCredentials: () => undefined }))
    await expect(noCredentials.getPlayAddress('s1', '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.AUTH_ERROR,
    })
  })

  it('rejects traversal paths and start files outside the playlist', async () => {
    const deps = makeDeps()
    const service = createMpvService(deps)

    await expect(service.play('s1', ['/../secret.mp4'], '/../secret.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
    await expect(service.play('s1', ['/a.mp4', '/b.mp4'], '/c.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.INVALID_CONFIG,
    })
  })

  it('writes the playlist, launches mpv with the start index and cleans up on exit', async () => {
    let capturedArgs: readonly string[] | undefined
    let exitListener: (() => void) | undefined
    const launch = vi.fn((_executable: string, args: readonly string[]) => {
      capturedArgs = args
      return Promise.resolve({
        onExit: (listener: () => void) => {
          exitListener = listener
        },
      })
    })
    const deps = makeDeps({ launch })
    const service = createMpvService(deps)

    await service.play('s1', ['/a.mp4', '/b.mp4'], '/b.mp4')

    expect(launch).toHaveBeenCalledTimes(1)
    expect(launch.mock.calls[0]?.[0]).toBe('C:/mpv/mpv.exe')
    const playlistArg = capturedArgs?.find((arg) => arg.startsWith('--playlist='))
    expect(playlistArg?.startsWith('--playlist=')).toBe(true)
    const playlistPath = playlistArg?.slice('--playlist='.length) ?? ''
    expect(await readFile(playlistPath, 'utf8')).toBe(
      'https://s3.example/a.mp4?signed=1\nhttps://s3.example/b.mp4?signed=1\n',
    )
    expect(capturedArgs).toEqual([
      '--hwdec=auto-safe',
      '--{',
      `--playlist=${playlistPath}`,
      '--load-unsafe-playlists',
      '--}',
      '--playlist-start=1',
    ])

    expect(exitListener).toBeDefined()
    if (exitListener === undefined) throw new Error('missing exit listener')
    exitListener()
    await waitForMissing(playlistPath)
  })

  it('removes the playlist and rejects when launch or temp write fails', async () => {
    const failingLaunchDeps = makeDeps({
      launch: vi.fn((): Promise<never> => Promise.reject(new Error('spawn failed'))),
    })
    const service = createMpvService(failingLaunchDeps)
    await expect(service.play('s1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.MPV_LAUNCH_FAILED,
    })
    expect(await readdir(tempDir)).toEqual([])

    const launch = vi.fn(() => Promise.resolve({ onExit: vi.fn() }))
    const missingTemp = createMpvService(
      makeDeps({ tempDir: () => join(tempDir, 'missing'), launch }),
    )
    await expect(missingTemp.play('s1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.MPV_LAUNCH_FAILED,
    })
    expect(launch).not.toHaveBeenCalled()
  })

  it('returns a copyable address without requiring mpv settings', async () => {
    const service = createMpvService(
      makeDeps({
        getSettings: () => ({ mpvPath: '', mpvArgs: [] }),
        getSession: () => ({ config: sftpConfig, isClosing: false }),
        getCredentials: () => privateKeyCredentials,
      }),
    )

    await expect(service.getPlayAddress('s1', '/home/movie.mkv')).resolves.toBe(
      formatMpvAddress({
        url: 'sftp://alice:secret@sftp.example.com:22/home/movie.mkv',
        extraArgs: [
          '--stream-lavf-o-append=verify=0',
          '--stream-lavf-o-append=private_key=C:/keys/id, ed25519',
        ],
      }),
    )
    await expect(service.getPlayAddress('s1', '/../secret.mkv')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
  })
})
