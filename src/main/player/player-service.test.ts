import { access, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig, PlayerSettings } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import type { PlayerProcessExit, PlayerProcessHandle } from './launcher.js'
import { createPlayerService, type PlayerServiceDeps } from './player-service.js'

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
  return {
    mpv: { path: 'C:/mpv/mpv.exe', args: [] },
    vlc: { path: 'C:/vlc/vlc.exe', args: [] },
    potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] },
    ...overrides,
  }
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

describe('player service', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'rivet-player-service-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  function createMockHandle(): {
    handle: PlayerProcessHandle
    emitOutput: (chunk: string) => void
    exit: (exitCode: number | null) => void
  } {
    let outputListener: ((chunk: string) => void) | undefined
    let exitListener: ((exit: PlayerProcessExit) => void) | undefined
    const handle: PlayerProcessHandle = {
      onOutput: vi.fn((listener: (chunk: string) => void) => {
        outputListener = listener
      }),
      onExit: vi.fn((listener: (exit: PlayerProcessExit) => void) => {
        exitListener = listener
      }),
    }
    return {
      handle,
      emitOutput: (chunk) => outputListener?.(chunk),
      exit: (exitCode) => exitListener?.({ exitCode, signal: null }),
    }
  }

  function makeDeps(overrides: Partial<PlayerServiceDeps> = {}): PlayerServiceDeps {
    const presign = vi.fn((path: string) => Promise.resolve(`https://s3.example${path}?signed=1`))
    return {
      getSession: () => ({ config: s3Config, isClosing: false, presign }),
      getCredentials: () => s3Credentials,
      getSettings: () => settings({ mpv: { path: 'C:/mpv/mpv.exe', args: ['--hwdec=auto-safe'] } }),
      tempDir: () => tempDir,
      launch: vi.fn(() => Promise.resolve(createMockHandle().handle)),
      notifyOutput: vi.fn(),
      ...overrides,
    }
  }

  it('rejects playback when the selected player path is not configured', async () => {
    const launch = vi.fn(() => Promise.resolve(createMockHandle().handle))
    const service = createPlayerService(
      makeDeps({
        getSettings: () => settings({ mpv: { path: '   ', args: [] } }),
        launch,
      }),
    )

    await expect(service.play('mpv', 's1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.PLAYER_NOT_CONFIGURED,
    })
    expect(launch).not.toHaveBeenCalled()
  })

  it('maps session, closing and credential failures to existing error codes', async () => {
    const missingSession = createPlayerService(makeDeps({ getSession: () => undefined }))
    await expect(missingSession.play('mpv', 's1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.SESSION_NOT_FOUND,
    })

    const closingSession = createPlayerService(
      makeDeps({ getSession: () => ({ config: s3Config, isClosing: true }) }),
    )
    await expect(closingSession.getPlayAddress('s1', '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.SESSION_CLOSING,
    })

    const noCredentials = createPlayerService(makeDeps({ getCredentials: () => undefined }))
    await expect(noCredentials.getPlayAddress('s1', '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.AUTH_ERROR,
    })
  })

  it('rejects traversal paths and start files outside the playlist', async () => {
    const service = createPlayerService(makeDeps())

    await expect(
      service.play('mpv', 's1', ['/../secret.mp4'], '/../secret.mp4'),
    ).rejects.toMatchObject({ code: ERROR_CODE.PATH_TRAVERSAL })
    await expect(service.play('mpv', 's1', ['/a.mp4', '/b.mp4'], '/c.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.INVALID_CONFIG,
    })
  })

  it('writes the playlist, launches mpv with the start index and cleans up on exit', async () => {
    let capturedArgs: readonly string[] | undefined
    let exitListener: ((exit: PlayerProcessExit) => void) | undefined
    const launch = vi.fn((_executable: string, args: readonly string[]) => {
      capturedArgs = args
      return Promise.resolve({
        onOutput: vi.fn(),
        onExit: (listener: (exit: PlayerProcessExit) => void) => {
          exitListener = listener
        },
      })
    })
    const service = createPlayerService(makeDeps({ launch }))

    await service.play('mpv', 's1', ['/a.mp4', '/b.mp4'], '/b.mp4')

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
    exitListener({ exitCode: 0, signal: null })
    await waitForMissing(playlistPath)
  })

  it('launches vlc with an #EXTM3U playlist and hoisted start item', async () => {
    let capturedArgs: readonly string[] | undefined
    const mock = createMockHandle()
    const launch = vi.fn((_executable: string, args: readonly string[]) => {
      capturedArgs = args
      return Promise.resolve(mock.handle)
    })
    const service = createPlayerService(
      makeDeps({
        launch,
        getSettings: () =>
          settings({
            mpv: { path: 'C:/mpv/mpv.exe', args: [] },
            vlc: { path: 'C:/vlc/vlc.exe', args: ['--no-video-title-show'] },
          }),
      }),
    )

    await service.play('vlc', 's1', ['/a.mp4', '/b.mp4'], '/b.mp4')

    expect(launch.mock.calls[0]?.[0]).toBe('C:/vlc/vlc.exe')
    const playlistPath = capturedArgs?.at(-1) ?? ''
    expect(await readFile(playlistPath, 'utf8')).toBe(
      '#EXTM3U\nhttps://s3.example/b.mp4?signed=1\nhttps://s3.example/a.mp4?signed=1\n',
    )
    const logArg = capturedArgs?.find((arg) => arg.startsWith('--logfile='))
    expect(logArg).toBeDefined()
    const logPath = logArg?.slice('--logfile='.length) ?? ''
    expect(capturedArgs).toEqual([
      '--no-video-title-show',
      '--no-one-instance',
      '--no-one-instance-when-started-from-file',
      '--playlist-autostart',
      '--file-logging',
      `--logfile=${logPath}`,
      playlistPath,
    ])

    mock.exit(0)
    await waitForMissing(playlistPath)
    await waitForMissing(logPath)
  })

  it('launches vlc for WebDAV HTTPS without rejecting relaxed certificate verification', async () => {
    let capturedArgs: readonly string[] | undefined
    const mock = createMockHandle()
    const launch = vi.fn((_executable: string, args: readonly string[]) => {
      capturedArgs = args
      return Promise.resolve(mock.handle)
    })
    const service = createPlayerService(
      makeDeps({
        launch,
        getSession: () => ({
          config: {
            id: 'c3',
            name: 'dav',
            protocol: 'webdav',
            host: 'dav.example.com',
            port: 8443,
            username: 'u',
            scheme: 'https',
            rejectUnauthorized: false,
          },
          isClosing: false,
        }),
        getCredentials: () => ({ kind: 'password', username: 'u', password: 'p' }),
      }),
    )

    await service.play('vlc', 's1', ['/a.mp4'], '/a.mp4')

    expect(launch).toHaveBeenCalledTimes(1)
    const playlistPath = capturedArgs?.at(-1) ?? ''
    expect(await readFile(playlistPath, 'utf8')).toBe(
      '#EXTM3U\nhttps://u:p@dav.example.com:8443/a.mp4\n',
    )
    const logPath =
      capturedArgs?.find((arg) => arg.startsWith('--logfile='))?.slice('--logfile='.length) ?? ''
    expect(capturedArgs?.slice(0, -1)).toEqual([
      '--no-one-instance',
      '--no-one-instance-when-started-from-file',
      '--playlist-autostart',
      '--file-logging',
      `--logfile=${logPath}`,
    ])
  })

  it('reports full mpv output when the player exits with an error', async () => {
    const captured = createMockHandle()
    const notifyOutput = vi.fn()
    let playlistPath = ''
    const launch = vi.fn((_executable: string, args: readonly string[]) => {
      playlistPath = args.find((arg) => arg.startsWith('--playlist='))?.slice(11) ?? ''
      return Promise.resolve(captured.handle)
    })
    const service = createPlayerService(makeDeps({ launch, notifyOutput }))

    await service.play('mpv', 's1', ['/a.mp4'], '/a.mp4')
    captured.emitOutput('No protocol handler found to open URL smb://host/share/a.mp4\n')
    captured.emitOutput('Exiting... (Errors when loading file)\n')
    captured.exit(2)

    await waitForMissing(playlistPath)
    expect(notifyOutput).toHaveBeenCalledWith({
      playerId: 'mpv',
      output:
        'No protocol handler found to open URL smb://host/share/a.mp4\nExiting... (Errors when loading file)\n',
      exitCode: 2,
    })
  })

  it('does not report normal mpv output on a clean exit', async () => {
    const captured = createMockHandle()
    const notifyOutput = vi.fn()
    const launch = vi.fn(() => Promise.resolve(captured.handle))
    const service = createPlayerService(makeDeps({ launch, notifyOutput }))

    await service.play('mpv', 's1', ['/a.mp4'], '/a.mp4')
    captured.emitOutput(' (+) Video --vid=1\n')
    captured.exit(0)
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(notifyOutput).not.toHaveBeenCalled()
  })

  it('captures vlc file log errors and reports the complete output', async () => {
    const captured = createMockHandle()
    const notifyOutput = vi.fn()
    let playlistPath = ''
    let logPath = ''
    const launch = vi.fn((_executable: string, args: readonly string[]) => {
      playlistPath = args.at(-1) ?? ''
      logPath = args.find((arg) => arg.startsWith('--logfile='))?.slice('--logfile='.length) ?? ''
      return Promise.resolve(captured.handle)
    })
    const service = createPlayerService(makeDeps({ launch, notifyOutput }))

    await service.play('vlc', 's1', ['/a.mp4'], '/a.mp4')
    await writeFile(
      logPath,
      'main debug: starting\nsftp error: Impossible to open the connection\nmain debug: dead input\n',
      'utf8',
    )
    captured.exit(0)

    await waitForMissing(playlistPath)
    await waitForMissing(logPath)
    expect(notifyOutput).toHaveBeenCalledWith({
      playerId: 'vlc',
      output:
        'main debug: starting\nsftp error: Impossible to open the connection\nmain debug: dead input\n',
      exitCode: 0,
    })
  })

  it('reports a non-zero exit with empty output', async () => {
    const captured = createMockHandle()
    const notifyOutput = vi.fn()
    const launch = vi.fn(() => Promise.resolve(captured.handle))
    const service = createPlayerService(makeDeps({ launch, notifyOutput }))

    await service.play('mpv', 's1', ['/a.mp4'], '/a.mp4')
    captured.exit(3)
    await vi.waitFor(() => {
      expect(notifyOutput).toHaveBeenCalledWith({
        playerId: 'mpv',
        output: '',
        exitCode: 3,
      })
    })
  })

  it('removes the playlist and rejects when launch or temp write fails', async () => {
    const failingLaunchService = createPlayerService(
      makeDeps({
        launch: vi.fn((): Promise<never> => Promise.reject(new Error('spawn failed'))),
      }),
    )
    await expect(
      failingLaunchService.play('mpv', 's1', ['/a.mp4'], '/a.mp4'),
    ).rejects.toMatchObject({ code: ERROR_CODE.PLAYER_LAUNCH_FAILED })
    expect(await readdir(tempDir)).toEqual([])

    const launch = vi.fn(() => Promise.resolve(createMockHandle().handle))
    const missingTemp = createPlayerService(
      makeDeps({ tempDir: () => join(tempDir, 'missing'), launch }),
    )
    await expect(missingTemp.play('mpv', 's1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.PLAYER_LAUNCH_FAILED,
    })
    expect(launch).not.toHaveBeenCalled()
  })

  it('rejects potplayer for sftp and smb sessions', async () => {
    const launch = vi.fn(() => Promise.resolve(createMockHandle().handle))
    const sftpService = createPlayerService(
      makeDeps({
        launch,
        getSettings: () =>
          settings({ potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] } }),
        getSession: () => ({ config: sftpConfig, isClosing: false }),
        getCredentials: () => privateKeyCredentials,
      }),
    )
    await expect(sftpService.play('potplayer', 's1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.PLAYER_PROTOCOL_UNSUPPORTED,
    })

    const smbConfig: ConnectionConfig = {
      id: 'c3',
      name: 'smb',
      protocol: 'smb',
      host: 'nas.example.com',
      port: 445,
      username: 'bob',
      share: 'videos',
    }
    const smbService = createPlayerService(
      makeDeps({
        launch,
        getSettings: () =>
          settings({ potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: [] } }),
        getSession: () => ({ config: smbConfig, isClosing: false }),
        getCredentials: () => ({ kind: 'password', username: 'bob', password: 'pw' }),
      }),
    )
    await expect(smbService.play('potplayer', 's1', ['/a.mp4'], '/a.mp4')).rejects.toMatchObject({
      code: ERROR_CODE.PLAYER_PROTOCOL_UNSUPPORTED,
    })
    expect(launch).not.toHaveBeenCalled()
  })

  it('launches potplayer for s3 with a hoisted m3u playlist and new instance flag', async () => {
    let capturedArgs: readonly string[] | undefined
    const launch = vi.fn((_executable: string, args: readonly string[]) => {
      capturedArgs = args
      return Promise.resolve(createMockHandle().handle)
    })
    const service = createPlayerService(
      makeDeps({
        launch,
        getSettings: () =>
          settings({
            potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
          }),
      }),
    )

    await service.play('potplayer', 's1', ['/a.mp4', '/b.mp4'], '/b.mp4')

    expect(launch.mock.calls[0]?.[0]).toBe('C:/PotPlayer/PotPlayerMini64.exe')
    const playlistPath = capturedArgs?.[0] ?? ''
    expect(playlistPath.endsWith('.m3u')).toBe(true)
    expect(await readFile(playlistPath, 'utf8')).toBe(
      '#EXTM3U\nhttps://s3.example/b.mp4?signed=1\nhttps://s3.example/a.mp4?signed=1\n',
    )
    expect(capturedArgs).toEqual([playlistPath, '/volume=80', '/new'])
  })

  it('returns a neutral copyable address without requiring player settings', async () => {
    const service = createPlayerService(
      makeDeps({
        getSettings: () => settings({ mpv: { path: '', args: [] }, vlc: { path: '', args: [] } }),
        getSession: () => ({ config: sftpConfig, isClosing: false }),
        getCredentials: () => privateKeyCredentials,
      }),
    )

    await expect(service.getPlayAddress('s1', '/home/movie.mkv')).resolves.toBe(
      [
        'sftp://alice:secret@sftp.example.com:22/home/movie.mkv',
        '# sftp-verify=false',
        '# sftp-private-key=C:/keys/id, ed25519',
      ].join('\n'),
    )
    await expect(service.getPlayAddress('s1', '/../secret.mkv')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
  })
})
