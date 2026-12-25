import { Readable, Writable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import type { Credentials } from '@shared/domain/credentials.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import type { SftpConnectOptions, SftpStatVfs } from './connection-types.js'
import { ProviderError } from '../errors.js'
import { createSftpProvider } from './provider.js'

const credentials: Credentials = { kind: 'password', username: 'u', password: 'p' }

function raw(name: string, kind: 'file' | 'directory' | 'symlink', path: string, size = 0) {
  return { name, kind, size, mtime: 0, path }
}

function makeConnection() {
  const entries = new Map<string, ReturnType<typeof raw>[]>()
  const stats = new Map<string, ReturnType<typeof raw>>()

  return {
    entries,
    stats,
    connect: vi.fn((_credentials: Credentials, _opts?: SftpConnectOptions) => Promise.resolve()),
    disconnect: vi.fn(() => Promise.resolve()),
    ping: vi.fn(() => Promise.resolve()),
    list: vi.fn((path: string) => Promise.resolve(entries.get(path) ?? [])),
    stat: vi.fn((path: string) => Promise.resolve(stats.get(path) ?? raw('', 'file', path))),
    lstat: vi.fn((path: string) => Promise.resolve(stats.get(path) ?? raw('', 'file', path))),
    mkdir: vi.fn((_path: string) => Promise.resolve()),
    rmdir: vi.fn((_path: string) => Promise.resolve()),
    unlink: vi.fn((_path: string, _signal?: AbortSignal) => Promise.resolve()),
    rename: vi.fn((_from: string, _to: string) => Promise.resolve()),
    chmod: vi.fn((_path: string, _mode: number) => Promise.resolve()),
    statvfs: vi.fn((): Promise<SftpStatVfs | null> => Promise.resolve(null)),
    exec: vi.fn((_command: string) => Promise.resolve('')),
    sshVersion: vi.fn(() => 'OpenSSH_8.4p1'),
    openRead: vi.fn((_path: string, _start: number) => Promise.resolve(Readable.from(['abc']))),
    openWrite: vi.fn((_path: string) =>
      Promise.resolve(
        new Writable({
          write(_chunk, _encoding, callback) {
            callback()
          },
        }),
      ),
    ),
  }
}

async function writeAll(stream: WritableStream<Uint8Array>, text: string): Promise<void> {
  const writer = stream.getWriter()
  await writer.write(new TextEncoder().encode(text))
  await writer.close()
}

describe('createSftpProvider', () => {
  it('connect 透传 hostVerifier 并报告能力快照', async () => {
    const connection = makeConnection()
    const hostVerifier = vi.fn(() => true)
    const provider = createSftpProvider(connection, { hostVerifier })

    await provider.connect(credentials)

    expect(connection.connect).toHaveBeenCalledWith(credentials, { hostVerifier })
    expect(provider.capabilities).toEqual({
      chmod: true,
      symlink: true,
      serverSideCopy: false,
      serverSideMove: true,
      atomicRename: true,
      dirIsEntity: true,
      caseSensitive: true,
    })
  })

  it('systemInfo 合并 exec 输出与 statvfs 容量', async () => {
    const connection = makeConnection()
    connection.statvfs.mockResolvedValue({
      blockSize: 4096,
      fragmentSize: 4096,
      blocks: 1000,
      freeBlocks: 400,
      availableBlocks: 300,
    })
    connection.exec.mockResolvedValue(
      [
        '@@os',
        '"Ubuntu 24.04.1 LTS"',
        '@@uname',
        'Linux',
        '6.8.0-45-generic',
        'x86_64',
        'web-01',
        '@@uptime',
        '372300.5',
        '@@now',
        '1717000000',
        '@@load',
        '0.42 0.38 0.31',
        '@@cpu',
        '8',
        '@@mem',
        'MemTotal: 8192000 kB',
        'MemAvailable: 4096000 kB',
      ].join('\n'),
    )
    const provider = createSftpProvider(connection)

    await expect(provider.systemInfo?.()).resolves.toEqual({
      commandAccess: true,
      sshVersion: 'OpenSSH_8.4p1',
      os: 'Ubuntu 24.04.1 LTS',
      hostname: 'web-01',
      kernel: '6.8.0-45-generic',
      arch: 'x86_64',
      uptimeSeconds: 372301,
      cpuCount: 8,
      load: { one: 0.42, five: 0.38, fifteen: 0.31 },
      memory: { totalBytes: 8192000 * 1024, availableBytes: 4096000 * 1024 },
      disk: { usedBytes: 4096 * 600, freeBytes: 4096 * 300 },
    })
  })

  it('命令被拒绝时保留 statvfs 容量并标记 commandAccess=false', async () => {
    const connection = makeConnection()
    connection.statvfs.mockResolvedValue({
      blockSize: 4096,
      fragmentSize: 4096,
      blocks: 1000,
      freeBlocks: 400,
      availableBlocks: 300,
    })
    connection.exec.mockRejectedValue(new Error('This service allows sftp connections only'))
    const provider = createSftpProvider(connection)

    await expect(provider.systemInfo?.()).resolves.toEqual({
      commandAccess: false,
      sshVersion: 'OpenSSH_8.4p1',
      disk: { usedBytes: 4096 * 600, freeBytes: 4096 * 300 },
    })
  })

  it('命令与容量都不可用时返回空信息', async () => {
    const connection = makeConnection()
    const provider = createSftpProvider(connection)

    await expect(provider.systemInfo?.()).resolves.toEqual({
      commandAccess: false,
      sshVersion: 'OpenSSH_8.4p1',
    })
  })

  it('list 产出带绝对路径的 Entry', async () => {
    const connection = makeConnection()
    connection.entries.set('/dir', [raw('a.txt', 'file', '/dir/a.txt', 3)])
    const provider = createSftpProvider(connection)

    const result: unknown[] = []
    for await (const entry of provider.list('/dir', { signal: new AbortController().signal })) {
      result.push(entry)
    }

    expect(result).toEqual([{ name: 'a.txt', kind: 'file', size: 3, mtime: 0, path: '/dir/a.txt' }])
  })

  it('mkdir recursive 逐段创建并忽略已存在', async () => {
    const connection = makeConnection()
    connection.mkdir.mockRejectedValueOnce(new ProviderError(ERROR_CODE.ALREADY_EXISTS))
    const provider = createSftpProvider(connection)

    await provider.mkdir('/a/b', { recursive: true, signal: new AbortController().signal })

    expect(connection.mkdir.mock.calls.map(([path]) => path)).toEqual(['/a', '/a/b'])
  })

  it('mkdir recursive 把协议无法区分的“已存在”当成已就绪', async () => {
    const connection = makeConnection()
    connection.stats.set('/a', raw('a', 'directory', '/a'))
    connection.stats.set('/a/b', raw('b', 'directory', '/a/b'))
    // OpenSSH 的 SFTPv3 对已存在目录只回 SSH_FX_FAILURE，没有专门的“已存在”状态码。
    connection.mkdir.mockImplementation((path: string) =>
      connection.stats.has(path)
        ? Promise.reject(new ProviderError(ERROR_CODE.MKDIR_ERROR, 'Failure'))
        : Promise.resolve(),
    )
    const provider = createSftpProvider(connection)

    await provider.mkdir('/a/b/c', { recursive: true, signal: new AbortController().signal })

    expect(connection.mkdir.mock.calls.map(([path]) => path)).toEqual(['/a', '/a/b', '/a/b/c'])
  })

  it('mkdir recursive 在父路径不是目录时仍抛错', async () => {
    const connection = makeConnection()
    connection.stats.set('/a', raw('a', 'file', '/a'))
    connection.mkdir.mockRejectedValue(new ProviderError(ERROR_CODE.MKDIR_ERROR, 'Failure'))
    const provider = createSftpProvider(connection)

    await expect(
      provider.mkdir('/a/b', { recursive: true, signal: new AbortController().signal }),
    ).rejects.toMatchObject({ code: ERROR_CODE.MKDIR_ERROR })
  })

  it('remove 对目录递归删除子项', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.entries.set('/dir', [
      raw('a.txt', 'file', '/dir/a.txt'),
      raw('sub', 'directory', '/dir/sub'),
    ])
    connection.stats.set('/dir/sub', raw('sub', 'directory', '/dir/sub'))
    connection.entries.set('/dir/sub', [])
    const provider = createSftpProvider(connection)

    await provider.remove('/dir')

    expect(connection.unlink).toHaveBeenCalledWith('/dir/a.txt', undefined)
    expect(connection.rmdir.mock.calls.map(([path]) => path).sort()).toEqual(['/dir', '/dir/sub'])
  })

  it('remove 只 lstat 根节点，子项复用 readdir 的 kind', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.entries.set('/dir', [
      raw('a.txt', 'file', '/dir/a.txt'),
      raw('sub', 'directory', '/dir/sub'),
    ])
    connection.entries.set('/dir/sub', [raw('b.txt', 'file', '/dir/sub/b.txt')])
    const provider = createSftpProvider(connection)

    await provider.remove('/dir')

    expect(connection.lstat).toHaveBeenCalledTimes(1)
    expect(connection.lstat).toHaveBeenCalledWith('/dir', undefined)
    expect(connection.stat).not.toHaveBeenCalled()
    expect(connection.unlink.mock.calls.map(([path]) => path).sort()).toEqual([
      '/dir/a.txt',
      '/dir/sub/b.txt',
    ])
    expect(connection.rmdir.mock.calls.map(([path]) => path).sort()).toEqual(['/dir', '/dir/sub'])
  })

  it('remove 对指向目录的软链接只 unlink，不递归目标', async () => {
    const connection = makeConnection()
    connection.entries.set('/dir', [raw('link', 'symlink', '/dir/link')])
    connection.lstat.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/dir/link' ? raw('link', 'symlink', path) : raw('dir', 'directory', path),
      ),
    )
    connection.stat.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/dir/link' ? raw('link', 'directory', path) : raw('dir', 'directory', path),
      ),
    )
    const provider = createSftpProvider(connection)

    await provider.remove('/dir')

    expect(connection.unlink.mock.calls.map(([path]) => path)).toEqual(['/dir/link'])
    expect(connection.list).not.toHaveBeenCalledWith('/dir/link', undefined)
    expect(connection.rmdir.mock.calls.map(([path]) => path)).toEqual(['/dir'])
  })

  it('remove 对同一层的文件使用有界并发', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.entries.set(
      '/dir',
      Array.from({ length: 40 }, (_, index) => raw(`f${index}`, 'file', `/dir/f${index}`)),
    )
    let inFlight = 0
    let maxInFlight = 0
    connection.unlink.mockImplementation(async () => {
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 1))
      inFlight -= 1
    })
    const provider = createSftpProvider(connection)

    await provider.remove('/dir')

    expect(maxInFlight).toBeGreaterThan(1)
    expect(maxInFlight).toBeLessThanOrEqual(16)
  })

  it('remove 不再自动走 exec，即使 exec 可用', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.entries.set('/dir', [raw('a.txt', 'file', '/dir/a.txt')])
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('rm -rf') ? 'rivet-exec-delete-ok' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await provider.remove('/dir')

    expect(connection.exec).not.toHaveBeenCalled()
    expect(connection.unlink).toHaveBeenCalledWith('/dir/a.txt', undefined)
    expect(connection.rmdir).toHaveBeenCalledWith('/dir', undefined)
  })

  it('remove 拒绝根路径和尾斜杠', async () => {
    const connection = makeConnection()
    const provider = createSftpProvider(connection)

    await expect(provider.remove('/')).rejects.toMatchObject({ code: ERROR_CODE.PATH_TRAVERSAL })
    await expect(provider.remove('/dir/')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
    expect(connection.lstat).not.toHaveBeenCalled()
  })

  it('remove 被取消时不开始删除', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    const provider = createSftpProvider(connection)
    const controller = new AbortController()
    controller.abort()

    await expect(provider.remove('/dir', controller.signal)).rejects.toThrow()
    expect(connection.list).not.toHaveBeenCalled()
  })

  it('removeFast 在 exec 可用时只发探测与 rm -rf', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('rm -rf') ? 'rivet-exec-delete-ok' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await provider.removeFast?.('/dir')

    const commands = connection.exec.mock.calls.map(([command]) => command)
    expect(commands[0]).toContain('command -v rm')
    expect(commands[1]).toBe("command rm -rf -- '/dir' 2>&1 && printf rivet-exec-delete-ok")
    expect(connection.list).not.toHaveBeenCalled()
    expect(connection.unlink).not.toHaveBeenCalled()
    expect(connection.rmdir).not.toHaveBeenCalled()
  })

  it('removeFast 在 exec 不可用时返回 NOT_SUPPORTED', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.exec.mockResolvedValue('')
    const provider = createSftpProvider(connection)

    await expect(provider.removeFast?.('/dir')).rejects.toMatchObject({
      code: ERROR_CODE.NOT_SUPPORTED,
    })
    expect(connection.unlink).not.toHaveBeenCalled()
    expect(connection.rmdir).not.toHaveBeenCalled()
  })

  it('removeFast 探测抛错时返回 DELETE_ERROR，且不缓存失败', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.exec.mockRejectedValueOnce(new ProviderError(ERROR_CODE.PING_ERROR, 'network down'))
    const provider = createSftpProvider(connection)

    await expect(provider.removeFast?.('/dir')).rejects.toMatchObject({
      code: ERROR_CODE.DELETE_ERROR,
      detail: { serverMessage: 'network down' },
    })

    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('rm -rf') ? 'rivet-exec-delete-ok' : 'rivet-exec-ok'),
    )
    await provider.removeFast?.('/dir')

    expect(connection.exec).toHaveBeenCalledTimes(3)
  })

  it('removeFast 对文件返回 DELETE_ERROR，不发 exec', async () => {
    const connection = makeConnection()
    connection.stats.set('/file.txt', raw('file.txt', 'file', '/file.txt'))
    const provider = createSftpProvider(connection)

    await expect(provider.removeFast?.('/file.txt')).rejects.toMatchObject({
      code: ERROR_CODE.DELETE_ERROR,
    })
    expect(connection.exec).not.toHaveBeenCalled()
    expect(connection.unlink).not.toHaveBeenCalled()
  })

  it('removeFast 对软链接返回 DELETE_ERROR，不递归目标', async () => {
    const connection = makeConnection()
    connection.lstat.mockResolvedValue(raw('link', 'symlink', '/link'))
    const provider = createSftpProvider(connection)

    await expect(provider.removeFast?.('/link')).rejects.toMatchObject({
      code: ERROR_CODE.DELETE_ERROR,
    })
    expect(connection.exec).not.toHaveBeenCalled()
    expect(connection.list).not.toHaveBeenCalled()
  })

  it('removeFast 在 rm 失败时返回 DELETE_ERROR 并带上 stderr', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('rm -rf') ? 'rm: cannot remove' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await expect(provider.removeFast?.('/dir')).rejects.toMatchObject({
      code: ERROR_CODE.DELETE_ERROR,
      detail: { serverMessage: 'rm: cannot remove' },
    })
  })

  it('removeFast 对含单引号的路径做 shell 转义', async () => {
    const connection = makeConnection()
    connection.lstat.mockResolvedValue(raw("it's", 'directory', "/dir/it's"))
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('rm -rf') ? 'rivet-exec-delete-ok' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await provider.removeFast?.("/dir/it's")

    const rm = connection.exec.mock.calls
      .map(([command]) => command)
      .find((command) => command.includes('rm -rf'))
    expect(rm).toBe("command rm -rf -- '/dir/it'\\''s' 2>&1 && printf rivet-exec-delete-ok")
  })

  it('removeFast 拒绝根路径和尾斜杠', async () => {
    const connection = makeConnection()
    const provider = createSftpProvider(connection)

    await expect(provider.removeFast?.('/')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
    await expect(provider.removeFast?.('/dir/')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
    expect(connection.exec).not.toHaveBeenCalled()
  })

  it('removeFast 被取消时不发 exec', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    const provider = createSftpProvider(connection)
    const controller = new AbortController()
    controller.abort()

    await expect(provider.removeFast?.('/dir', controller.signal)).rejects.toThrow()
    expect(connection.exec).not.toHaveBeenCalled()
  })

  it('rename 目标已存在时返回 ALREADY_EXISTS，不删除目标', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir/a.txt', raw('a.txt', 'file', '/dir/a.txt'))
    connection.stats.set('/dir/b.txt', raw('b.txt', 'file', '/dir/b.txt'))
    const provider = createSftpProvider(connection)

    await expect(provider.rename('/dir/a.txt', '/dir/b.txt')).rejects.toMatchObject({
      code: ERROR_CODE.ALREADY_EXISTS,
    })
    expect(connection.unlink).not.toHaveBeenCalled()
    expect(connection.rename).not.toHaveBeenCalled()
  })

  it('rename 源与目标相同时直接返回', async () => {
    const connection = makeConnection()
    const provider = createSftpProvider(connection)

    await provider.rename('/dir/a.txt', '/dir/a.txt')

    expect(connection.unlink).not.toHaveBeenCalled()
    expect(connection.rename).not.toHaveBeenCalled()
  })

  it('rename 目标不存在时直接改名，不先删除', async () => {
    const connection = makeConnection()
    connection.stat.mockRejectedValue(new ProviderError(ERROR_CODE.NOT_FOUND, 'missing'))
    const provider = createSftpProvider(connection)

    await provider.rename('/dir/a.txt', '/dir/b.txt')

    expect(connection.unlink).not.toHaveBeenCalled()
    expect(connection.rename).toHaveBeenCalledWith('/dir/a.txt', '/dir/b.txt', undefined)
  })

  it('openWrite 写临时文件并在 commit 时 rename', async () => {
    const connection = makeConnection()
    const provider = createSftpProvider(connection)

    const handle = await provider.openWrite('/dir/a.txt', { overwrite: true })
    await writeAll(handle.stream, 'hello')
    await handle.commit()

    const tempPath = connection.openWrite.mock.calls[0]?.[0]
    expect(tempPath).toMatch(/^\/dir\/\.a\.txt\..+\.rivet-tmp$/)
    expect(connection.rename).toHaveBeenCalledWith(tempPath, '/dir/a.txt')
    expect(connection.openWrite).toHaveBeenCalledWith(tempPath, 'wx', expect.any(AbortSignal))
  })

  it('openWrite 覆盖已存在目标时先备份再换入，成功后删除备份', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir/a.txt', raw('a.txt', 'file', '/dir/a.txt'))
    // 模拟 SFTPv3：RENAME 不覆盖已存在目标。
    connection.rename.mockImplementation((from: string, to: string) => {
      if (connection.stats.has(to)) {
        return Promise.reject(new ProviderError(ERROR_CODE.RENAME_ERROR, 'Failure'))
      }
      const entry = connection.stats.get(from)
      if (entry !== undefined) {
        connection.stats.delete(from)
        connection.stats.set(to, entry)
      }
      return Promise.resolve()
    })
    connection.unlink.mockImplementation((path: string) => {
      connection.stats.delete(path)
      return Promise.resolve()
    })
    const provider = createSftpProvider(connection)

    const handle = await provider.openWrite('/dir/a.txt', { overwrite: true })
    const tempPath = connection.openWrite.mock.calls[0]?.[0] ?? ''
    connection.stats.set(tempPath, raw('temp', 'file', tempPath))
    await writeAll(handle.stream, 'hello')
    await handle.commit()

    expect(connection.rename).toHaveBeenCalledTimes(2)
    expect(connection.unlink).toHaveBeenCalledTimes(1)
    const [removed] = connection.unlink.mock.calls[0] ?? []
    expect(removed).toMatch(/^\/dir\/\.a\.txt\..+\.rivet-tmp$/)
    expect(removed).not.toBe('/dir/a.txt')
    expect(connection.stats.has('/dir/a.txt')).toBe(true)
    expect(connection.stats.size).toBe(1)
  })

  it('openWrite 换入失败时恢复旧目标并清理临时文件', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir/a.txt', raw('old', 'file', '/dir/a.txt'))
    let failMoveIn = true
    connection.rename.mockImplementation((from: string, to: string) => {
      if (to === '/dir/a.txt' && from !== '/dir/a.txt' && failMoveIn) {
        failMoveIn = false
        return Promise.reject(new ProviderError(ERROR_CODE.RENAME_ERROR, 'boom'))
      }
      if (connection.stats.has(to)) {
        return Promise.reject(new ProviderError(ERROR_CODE.RENAME_ERROR, 'Failure'))
      }
      const entry = connection.stats.get(from)
      if (entry !== undefined) {
        connection.stats.delete(from)
        connection.stats.set(to, entry)
      }
      return Promise.resolve()
    })
    connection.unlink.mockImplementation((path: string) => {
      connection.stats.delete(path)
      return Promise.resolve()
    })
    const provider = createSftpProvider(connection)

    const handle = await provider.openWrite('/dir/a.txt', { overwrite: true })
    await writeAll(handle.stream, 'hello')
    await expect(handle.commit()).rejects.toMatchObject({ code: ERROR_CODE.RENAME_ERROR })

    expect(connection.stats.get('/dir/a.txt')?.name).toBe('old')
    expect(connection.stats.size).toBe(1)
    const removed = connection.unlink.mock.calls[0]?.[0]
    expect(removed).not.toBe('/dir/a.txt')
  })

  it('openWrite 目标不存在时 commit 不删除远端文件', async () => {
    const connection = makeConnection()
    connection.stat.mockRejectedValue(new ProviderError(ERROR_CODE.NOT_FOUND, 'no such file'))
    const provider = createSftpProvider(connection)

    const handle = await provider.openWrite('/dir/a.txt', { overwrite: true })
    await writeAll(handle.stream, 'hello')
    await handle.commit()

    expect(connection.unlink).not.toHaveBeenCalled()
    expect(connection.rename).toHaveBeenCalledTimes(1)
  })

  it('openWrite 的 abort 在请求已取消时仍删除临时文件', async () => {
    const connection = makeConnection()
    connection.unlink.mockImplementation((path: string, signal?: AbortSignal) => {
      signal?.throwIfAborted()
      return Promise.resolve(path).then(() => undefined)
    })
    const controller = new AbortController()
    const provider = createSftpProvider(connection)

    const handle = await provider.openWrite('/dir/a.txt', {
      overwrite: true,
      signal: controller.signal,
    })
    controller.abort()
    await handle.abort()

    const tempPath = connection.openWrite.mock.calls[0]?.[0]
    expect(connection.unlink).toHaveBeenCalledWith(tempPath)
  })

  it('openWrite 的 abort 不等待远端 unlink 完成', async () => {
    const connection = makeConnection()
    connection.unlink.mockImplementation(() => new Promise<void>(() => {}))
    const controller = new AbortController()
    const provider = createSftpProvider(connection)

    const handle = await provider.openWrite('/dir/a.txt', {
      overwrite: true,
      signal: controller.signal,
    })
    controller.abort()
    await expect(handle.abort()).resolves.toBeUndefined()
    expect(connection.unlink).toHaveBeenCalled()
  })

  it('overwrite 为 false 且目标存在时直接拒绝', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir/a.txt', raw('a.txt', 'file', '/dir/a.txt'))
    const provider = createSftpProvider(connection)

    await expect(provider.openWrite('/dir/a.txt', { overwrite: false })).rejects.toMatchObject({
      code: 'ALREADY_EXISTS',
    })
    expect(connection.openWrite).not.toHaveBeenCalled()
  })

  it('copyFast 文件用一条 cp -a，不打开流', async () => {
    const connection = makeConnection()
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('cp -a') ? 'rivet-exec-copy-ok' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await provider.copyFast?.('/a.txt', '/dir/b.txt', 'file')

    const commands = connection.exec.mock.calls.map(([command]) => command)
    expect(commands[0]).toBe('command -v cp >/dev/null 2>&1 && printf rivet-exec-ok')
    expect(commands[1]).toBe("cp -a -- '/a.txt' '/dir/b.txt' 2>&1 && printf rivet-exec-copy-ok")
    expect(connection.openRead).not.toHaveBeenCalled()
    expect(connection.openWrite).not.toHaveBeenCalled()
  })

  it('copyFast 目录复制内容而不是嵌套一层', async () => {
    const connection = makeConnection()
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('cp -a') ? 'rivet-exec-copy-ok' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await provider.copyFast?.('/dir', '/other', 'directory')

    const commands = connection.exec.mock.calls.map(([command]) => command)
    expect(commands[1]).toBe(
      "mkdir -p -- '/other' 2>&1 && cp -a -- '/dir'/. '/other'/ 2>&1 && printf rivet-exec-copy-ok",
    )
    expect(connection.list).not.toHaveBeenCalled()
  })

  it('copyFast 探测不可用时返回 NOT_SUPPORTED', async () => {
    const connection = makeConnection()
    connection.exec.mockResolvedValue('')
    const provider = createSftpProvider(connection)

    await expect(provider.copyFast?.('/a.txt', '/b.txt', 'file')).rejects.toMatchObject({
      code: ERROR_CODE.NOT_SUPPORTED,
    })
    expect(connection.openRead).not.toHaveBeenCalled()
  })

  it('copyFast 文件目标已是目录时拒绝，不执行 cp', async () => {
    const connection = makeConnection()
    connection.stats.set('/dir', raw('dir', 'directory', '/dir'))
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('cp -a') ? 'rivet-exec-copy-ok' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await expect(provider.copyFast?.('/a.txt', '/dir', 'file')).rejects.toMatchObject({
      code: ERROR_CODE.COPY_ERROR,
    })
    expect(connection.exec.mock.calls.map(([command]) => command)).not.toContainEqual(
      expect.stringContaining('cp -a'),
    )
  })

  it('copyFast 失败时带 stderr 并清掉新建目标', async () => {
    const connection = makeConnection()
    connection.stat.mockRejectedValue(new ProviderError(ERROR_CODE.NOT_FOUND, 'missing'))
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('cp -a') ? 'cp: cannot create' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await expect(provider.copyFast?.('/a.txt', '/dir/b.txt', 'file')).rejects.toMatchObject({
      code: ERROR_CODE.COPY_ERROR,
      detail: { serverMessage: 'cp: cannot create' },
    })
    expect(connection.unlink).toHaveBeenCalledWith('/dir/b.txt', undefined)
  })

  it('copyFast 拒绝根路径与尾斜杠', async () => {
    const connection = makeConnection()
    const provider = createSftpProvider(connection)

    await expect(provider.copyFast?.('/', '/dst', 'directory')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
    await expect(provider.copyFast?.('/dir/', '/dst', 'directory')).rejects.toMatchObject({
      code: ERROR_CODE.PATH_TRAVERSAL,
    })
    expect(connection.exec).not.toHaveBeenCalled()
  })

  it('mkdir 递归在 exec 可用时只发一条 mkdir -p', async () => {
    const connection = makeConnection()
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('mkdir -p') ? 'rivet-exec-mkdir-ok' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await provider.mkdir('/a/b/c', { recursive: true })

    expect(connection.exec.mock.calls.map(([command]) => command)).toEqual([
      'command -v mkdir >/dev/null 2>&1 && printf rivet-exec-ok',
      "mkdir -p -- '/a/b/c' 2>&1 && printf rivet-exec-mkdir-ok",
    ])
    expect(connection.mkdir).not.toHaveBeenCalled()
  })

  it('mkdir 递归探测不可用时回退逐段 SFTP', async () => {
    const connection = makeConnection()
    connection.exec.mockResolvedValue('')
    const provider = createSftpProvider(connection)

    await provider.mkdir('/a/b/c', { recursive: true })

    expect(connection.mkdir.mock.calls.map(([path]) => path)).toEqual(['/a', '/a/b', '/a/b/c'])
  })

  it('mkdir 递归在 mkdir -p 失败时回退逐段 SFTP', async () => {
    const connection = makeConnection()
    connection.exec.mockImplementation((command: string) =>
      Promise.resolve(command.includes('mkdir -p') ? 'mkdir: permission denied' : 'rivet-exec-ok'),
    )
    const provider = createSftpProvider(connection)

    await provider.mkdir('/a/b', { recursive: true })

    expect(connection.mkdir.mock.calls.map(([path]) => path)).toEqual(['/a', '/a/b'])
  })

  it('openRead 关闭时销毁底层流', async () => {
    const connection = makeConnection()
    const provider = createSftpProvider(connection)

    const handle = await provider.openRead('/a.txt', {})
    await handle.close()

    const stream = (await connection.openRead.mock.results[0]?.value) as Readable
    expect(stream.destroyed).toBe(true)
  })
})
