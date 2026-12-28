import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConnectionConfig } from '@shared/types/index.js'
import { ERROR_CODE, TIMEOUTS } from '@shared/constants/index.js'
import type { SftpOpenFlag } from './connection-types.js'
import type { Ssh2SftpPort } from './ssh2-connection.js'
import { Ssh2SftpConnection } from './ssh2-connection.js'

const config: ConnectionConfig = {
  id: 'conn-1',
  name: 'Test',
  protocol: 'sftp',
  host: 'example.com',
  port: 2222,
  username: 'alice',
}

type Listener = (...args: unknown[]) => void

function stats(options: {
  directory?: boolean
  symlink?: boolean
  size?: number
  mtime?: number
  mode?: number
}) {
  return {
    isDirectory: () => options.directory ?? false,
    isFile: () => !options.directory && !options.symlink,
    isSymbolicLink: () => options.symlink ?? false,
    size: options.size ?? 0,
    mtime: options.mtime ?? 0,
    mode: options.mode ?? 0o100644,
  }
}

/** 复刻 ssh2 的 SFTP 错误形状：message 是状态码文案，code 是数值状态码。 */
function statusError(code: number, message: string): Error {
  return Object.assign(new Error(message), { code })
}

function makeSftp() {
  return {
    readdir: vi.fn((_path: string, cb: (error?: Error | null, entries?: unknown[]) => void) =>
      cb(null, []),
    ),
    stat: vi.fn((_path: string, cb: (error?: Error | null, result?: unknown) => void) =>
      cb(null, stats({})),
    ),
    lstat: vi.fn((_path: string, cb: (error?: Error | null, result?: unknown) => void) =>
      cb(null, stats({})),
    ),
    mkdir: vi.fn((_path: string, cb: (error?: Error | null) => void) => cb(null)),
    rmdir: vi.fn((_path: string, cb: (error?: Error | null) => void) => cb(null)),
    unlink: vi.fn((_path: string, cb: (error?: Error | null) => void) => cb(null)),
    rename: vi.fn((_from: string, _to: string, cb: (error?: Error | null) => void) => cb(null)),
    chmod: vi.fn((_path: string, _mode: number, cb: (error?: Error | null) => void) => cb(null)),
    ext_openssh_statvfs: vi.fn(
      (_path: string, cb: (error: Error | undefined, fsInfo?: unknown) => void) =>
        cb(undefined, {
          f_bsize: 4096,
          f_frsize: 4096,
          f_blocks: 1000,
          f_bfree: 400,
          f_bavail: 300,
        }),
    ),
    open: vi.fn(
      (
        _path: string,
        _flags: SftpOpenFlag,
        _mode: number,
        cb: (error: Error | null | undefined, handle: Buffer) => void,
      ) => cb(null, Buffer.from('handle')),
    ),
    read: vi.fn(
      (
        _handle: Buffer,
        _buffer: Buffer,
        _offset: number,
        _length: number,
        _position: number,
        cb: (error: Error | null | undefined, bytesRead: number) => void,
      ) => cb(null, 0),
    ),
    write: vi.fn(
      (
        _handle: Buffer,
        _buffer: Buffer,
        _offset: number,
        _length: number,
        _position: number,
        cb: (error?: Error | null) => void,
      ) => cb(null),
    ),
    close: vi.fn((_handle: Buffer, cb: (error?: Error | null) => void) => cb(null)),
  }
}

function makeClient(
  options: { autoReady?: boolean; sftp?: Ssh2SftpPort; remoteVer?: string } = {},
) {
  const listeners = new Map<string, Listener[]>()
  const client = {
    _remoteVer: options.remoteVer,
    on: vi.fn((event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener])
    }),
    removeListener: vi.fn((event: string, listener: Listener) => {
      listeners.set(
        event,
        (listeners.get(event) ?? []).filter((item) => item !== listener),
      )
    }),
    connect: vi.fn((_options: Record<string, unknown>) => {
      if (options.autoReady !== false) {
        queueMicrotask(() => emit('ready'))
      }
    }),
    end: vi.fn(),
    sftp: vi.fn((cb: (error?: Error | null, sftp?: Ssh2SftpPort) => void) => {
      queueMicrotask(() => cb(null, options.sftp ?? makeSftp()))
    }),
    exec: vi.fn(),
    emit,
  }

  function emit(event: 'ready' | 'error', ...args: unknown[]): void {
    const current = listeners.get(event) ?? []
    // Node 的 EventEmitter 无 error 监听器时直接抛出，复刻语义才能复现崩溃。
    if (event === 'error' && current.length === 0) throw args[0]
    for (const listener of current) listener(...args)
  }

  return client
}

describe('Ssh2SftpConnection', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('connect 记录 SSH 服务端标识', async () => {
    const client = makeClient({ remoteVer: 'OpenSSH_8.4p1' })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })

    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    expect(connection.sshVersion()).toBe('OpenSSH_8.4p1')
  })

  it('connect 把认证配置与 hostVerifier 交给 ssh2', async () => {
    const client = makeClient()
    const hostVerifier = vi.fn(() => true)
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })

    await connection.connect(
      { kind: 'password', username: 'alice', password: 'secret' },
      { hostVerifier },
    )

    expect(client.connect).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'example.com',
        port: 2222,
        username: 'alice',
        password: 'secret',
        readyTimeout: TIMEOUTS.SSH_HANDSHAKE,
        hostVerifier,
      }),
    )
  })

  it('私钥认证把 Buffer 与 passphrase 交给 ssh2', async () => {
    const client = makeClient()
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })

    await connection.connect({
      kind: 'privateKey',
      username: 'alice',
      privateKeyPath: process.execPath,
      passphrase: 'p@ss',
    })

    const connectOptions = client.connect.mock.calls[0]?.[0]
    expect(connectOptions?.privateKey).toBeInstanceOf(Buffer)
    expect(connectOptions?.passphrase).toBe('p@ss')
  })

  it('认证错误映射为稳定错误码', async () => {
    // agent 认证依赖环境变量；Ubuntu CI 没有 ssh-agent，显式注入保证测试可重复。
    vi.stubEnv('SSH_AUTH_SOCK', '/tmp/rivet-test-agent.sock')
    const client = makeClient({ autoReady: false })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })

    const pending = expect(
      connection.connect({ kind: 'agent', username: 'alice' }),
    ).rejects.toMatchObject({ code: 'AGENT_NO_IDENTITY' })
    await vi.waitFor(() => {
      expect(client.on).toHaveBeenCalled()
    })
    client.emit('error', new Error('All configured authentication methods failed'))

    await pending
    expect(client.end).toHaveBeenCalled()
  })

  it('list 映射 ssh2 的 attrs、longname 与时间', async () => {
    const sftp = makeSftp()
    sftp.readdir.mockImplementation(
      (_path: string, cb: (error?: Error | null, entries?: unknown[]) => void) => {
        cb(null, [
          {
            filename: 'a.txt',
            longname: '-rw-r--r-- 1 alice staff 3 Jan 1 00:00 a.txt',
            attrs: stats({ size: 3, mtime: 1700000000, mode: 0o100644 }),
          },
        ])
      },
    )
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    const entries = await connection.list('/dir')

    expect(entries).toEqual([
      {
        name: 'a.txt',
        kind: 'file',
        size: 3,
        mtime: 1700000000000,
        permissions: 'rw-r--r--',
        mode: 0o100644,
        owner: 'alice',
      },
    ])
  })

  it('stat 把类型与路径映射为 RawSftpEntry', async () => {
    const sftp = makeSftp()
    sftp.stat.mockImplementation(
      (_path: string, cb: (error?: Error | null, result?: unknown) => void) => {
        cb(null, stats({ directory: true, size: 0, mtime: 1, mode: 0o40755 }))
      },
    )
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    expect(await connection.stat('/dir')).toMatchObject({
      name: 'dir',
      kind: 'directory',
      permissions: 'rwxr-xr-x',
    })
  })

  it('lstat 不跟随符号链接', async () => {
    const sftp = makeSftp()
    sftp.lstat.mockImplementation(
      (_path: string, cb: (error?: Error | null, result?: unknown) => void) => {
        cb(null, stats({ symlink: true, size: 0, mtime: 1, mode: 0o120777 }))
      },
    )
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    expect(await connection.lstat('/link')).toMatchObject({ name: 'link', kind: 'symlink' })
    expect(sftp.lstat).toHaveBeenCalled()
    expect(sftp.stat).not.toHaveBeenCalled()
  })

  it('保留 ssh2 SFTP 状态码的语义', async () => {
    const sftp = makeSftp()
    sftp.stat.mockImplementation((_path: string, cb: (error?: Error | null) => void) =>
      cb(statusError(2, 'No such file or directory')),
    )
    sftp.unlink.mockImplementation((_path: string, cb: (error?: Error | null) => void) =>
      cb(statusError(3, 'Permission denied')),
    )
    sftp.mkdir.mockImplementation((_path: string, cb: (error?: Error | null) => void) =>
      cb(statusError(4, 'Failure')),
    )
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    await expect(connection.stat('/missing')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(connection.unlink('/x')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    await expect(connection.mkdir('/exists')).rejects.toMatchObject({
      code: 'MKDIR_ERROR',
      message: 'Failure',
    })
  })

  it('signal 中止会销毁打开的读流', async () => {
    const sftp = makeSftp()
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })
    const controller = new AbortController()

    const stream = await connection.openRead('/a.txt', 0, controller.signal)
    controller.abort()

    expect(stream.destroyed).toBe(true)
  })

  it('取消信号立即放弃在途 stat/list/mkdir，不等 SFTP 响应', async () => {
    const sftp = makeSftp()
    sftp.stat.mockImplementation(() => {})
    sftp.readdir.mockImplementation(() => {})
    sftp.mkdir.mockImplementation(() => {})
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })
    const controller = new AbortController()

    const stat = connection.stat('/a', controller.signal)
    const list = connection.list('/dir', controller.signal)
    const mkdir = connection.mkdir('/dir', controller.signal)
    controller.abort()

    await expect(stat).rejects.toMatchObject({ code: ERROR_CODE.REQUEST_ABORTED })
    await expect(list).rejects.toMatchObject({ code: ERROR_CODE.REQUEST_ABORTED })
    await expect(mkdir).rejects.toMatchObject({ code: ERROR_CODE.REQUEST_ABORTED })
  })

  it('openWrite 在途被取消时立即失败，晚到句柄后台关闭并清理临时文件', async () => {
    const sftp = makeSftp()
    let finishOpen: ((error: Error | null | undefined, handle: Buffer) => void) | undefined
    sftp.open.mockImplementation((_path, _flags, _mode, cb) => {
      finishOpen = cb
    })
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })
    const controller = new AbortController()

    const pending = connection.openWrite('/tmp/a.rivet-tmp', 'wx', controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ code: ERROR_CODE.REQUEST_ABORTED })

    finishOpen?.(null, Buffer.from('handle'))
    expect(sftp.close).toHaveBeenCalled()
    expect(sftp.unlink).toHaveBeenCalledWith('/tmp/a.rivet-tmp', expect.any(Function))
  })

  it('statvfs 映射 OpenSSH 扩展字段', async () => {
    const sftp = makeSftp()
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    await expect(connection.statvfs('/')).resolves.toEqual({
      blockSize: 4096,
      fragmentSize: 4096,
      blocks: 1000,
      freeBlocks: 400,
      availableBlocks: 300,
    })
  })

  it('statvfs 在服务端未声明扩展时返回 null', async () => {
    const sftp = makeSftp()
    sftp.ext_openssh_statvfs.mockImplementation(() => {
      throw new Error('Server does not support this extended request')
    })
    const client = makeClient({ sftp })
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    await expect(connection.statvfs('/')).resolves.toBeNull()
  })

  it('exec 收集 stdout 并在通道关闭时返回', async () => {
    const client = makeClient()
    const listeners = new Map<string, Array<(...args: unknown[]) => void>>()
    const channel = {
      on: (event: string, listener: (...args: unknown[]) => void): void => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener])
      },
      close: vi.fn(() => {
        for (const listener of listeners.get('close') ?? []) listener()
      }),
    }
    const emit = (event: string, ...args: unknown[]): void => {
      for (const listener of listeners.get(event) ?? []) listener(...args)
    }
    client.exec.mockImplementation(
      (_command: string, callback: (error?: Error | null, channel?: unknown) => void) => {
        callback(undefined, channel)
      },
    )

    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    const pending = connection.exec('uname -a')
    emit('data', Buffer.from('Linux'))
    emit('data', Buffer.from(' host'))
    emit('close')

    await expect(pending).resolves.toBe('Linux host')
  })

  it('exec 中止时关闭通道并返回 REQUEST_ABORTED', async () => {
    const client = makeClient()
    const channel = { on: vi.fn(), close: vi.fn() }
    client.exec.mockImplementation(
      (_command: string, callback: (error?: Error | null, channel?: unknown) => void) => {
        callback(undefined, channel)
      },
    )

    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    const controller = new AbortController()
    const pending = connection.exec('uname -a', controller.signal)
    controller.abort()

    await expect(pending).rejects.toMatchObject({ code: ERROR_CODE.REQUEST_ABORTED })
    expect(channel.close).toHaveBeenCalled()
  })

  it('连接建立后的传输层错误由常驻监听器接住，不会成为未捕获异常', async () => {
    const client = makeClient()
    const connection = new Ssh2SftpConnection(config, { createClient: () => client })
    await connection.connect({ kind: 'password', username: 'alice', password: 'secret' })

    // 掉线时 ssh2 原样 emit ECONNRESET，无人监听会抛出并结束主进程。
    expect(() => client.emit('error', new Error('read ECONNRESET'))).not.toThrow()

    await expect(connection.list('/')).rejects.toMatchObject({ code: ERROR_CODE.CONN_FAILED })
  })
})
