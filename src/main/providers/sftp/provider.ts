import { Readable, Writable } from 'node:stream'
import { finished } from 'node:stream/promises'
import type { Capabilities, Entry } from '@shared/domain/entry.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { getParentPath, joinPaths, normalizePath } from '@shared/utils/index.js'
import type { FileProvider, ReadHandle, WriteHandle } from '../types.js'
import type { RawSftpEntry, SftpConnection } from './connection-types.js'
import { remoteTempPath } from '../../utils/temp-path.js'
import { ProviderError } from '../errors.js'
import { SFTP_OPEN_FLAG } from './connection-types.js'
import {
  parseSystemInfo,
  SYSTEM_INFO_SCRIPT,
  toDiskUsage,
  type SystemInfoDetails,
} from './system-info.js'

const CAPABILITIES: Capabilities = {
  chmod: true,
  symlink: true,
  serverSideCopy: false,
  serverSideMove: true,
  atomicRename: true,
  dirIsEntity: true,
  caseSensitive: true,
}

function toEntry(raw: RawSftpEntry, parentPath: string): Entry {
  return {
    name: raw.name,
    kind: raw.kind,
    size: raw.size,
    mtime: raw.mtime,
    ...(raw.permissions !== undefined ? { permissions: raw.permissions } : {}),
    ...(raw.mode !== undefined ? { mode: raw.mode } : {}),
    ...(raw.owner !== undefined ? { owner: raw.owner } : {}),
    path: joinPaths(parentPath, raw.name),
  }
}

/** 每个 SFTP 通道同时在途的删除请求上限；服务端单线程也能靠流水线把 RTT 藏掉。 */
const DELETE_CONCURRENCY = 16

/** 失败时回传的 stderr 上限，避免把整段输出塞进错误详情。 */
const MAX_SERVER_MESSAGE_CHARS = 4096

const EXEC_DELETE_PROBE = 'command -v rm >/dev/null 2>&1 && printf rivet-exec-ok'
const EXEC_DELETE_PROBE_MARKER = 'rivet-exec-ok'
const EXEC_DELETE_MARKER = 'rivet-exec-delete-ok'

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function assertRemovablePath(path: string): void {
  if (
    path === '' ||
    path === '/' ||
    path.endsWith('/') ||
    !path.startsWith('/') ||
    path.includes('\0') ||
    path.split('/').includes('..')
  ) {
    throw new ProviderError(ERROR_CODE.PATH_TRAVERSAL, `refusing to remove path: ${path}`)
  }
}

async function runBounded<T>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0
  let failed = false

  const worker = async (): Promise<void> => {
    while (!failed) {
      const index = next
      next += 1
      const item = items[index]
      if (item === undefined) return
      try {
        await run(item)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
}

/**
 * 标准 SFTP 递归删除：readdir 已带 kind，按层并发 unlink/rmdir，避免逐项 stat 与串行往返。
 * 目录按层从深到浅删除，保证 rmdir 时子树已清空。
 */
async function removeDirectory(
  connection: SftpConnection,
  root: string,
  signal: AbortSignal | undefined,
): Promise<void> {
  const levels: string[][] = [[root]]

  for (let depth = 0; depth < levels.length; depth += 1) {
    const directories = levels[depth] ?? []
    const files: string[] = []
    const children: string[] = []

    await runBounded(directories, DELETE_CONCURRENCY, async (directory) => {
      signal?.throwIfAborted()
      for (const child of await connection.list(directory, signal)) {
        const childPath = joinPaths(directory, child.name)
        if (child.kind === 'directory') children.push(childPath)
        else files.push(childPath)
      }
    })

    await runBounded(files, DELETE_CONCURRENCY, (file) => connection.unlink(file, signal))
    if (children.length > 0) levels.push(children)
  }

  for (let depth = levels.length - 1; depth >= 0; depth -= 1) {
    await runBounded(levels[depth] ?? [], DELETE_CONCURRENCY, (directory) =>
      connection.rmdir(directory, signal),
    )
  }
}

interface ExecDelete {
  reset(): void
  remove(path: string, signal: AbortSignal | undefined): Promise<void>
}

/**
 * exec 快路径：探测服务端是否允许命令执行，成功则用一次 `rm -rf` 把整棵树交给服务端本地删除。
 * 探测失败返回 `NOT_SUPPORTED`；命令失败返回 `DELETE_ERROR`；取消错误原样抛出。
 */
function createExecDelete(connection: SftpConnection): ExecDelete {
  let available: boolean | undefined

  const unsupported = (): ProviderError =>
    new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'server does not allow command execution')

  const probe = async (signal: AbortSignal | undefined): Promise<boolean> => {
    const output = await connection.exec(EXEC_DELETE_PROBE, signal)
    return output.includes(EXEC_DELETE_PROBE_MARKER)
  }

  return {
    reset: () => {
      available = undefined
    },
    remove: async (path, signal) => {
      if (available === false) throw unsupported()
      if (available === undefined) {
        try {
          available = await probe(signal)
        } catch (error) {
          if (signal?.aborted) throw error
          // 探测本身失败（连接中断、通道被拒）不能当成「服务器不支持」并缓存，
          // 否则一次瞬断会让本会话后续快速删除全部误报 NOT_SUPPORTED。
          throw new ProviderError(ERROR_CODE.DELETE_ERROR, 'exec probe failed', {
            serverMessage: error instanceof Error ? error.message : String(error),
          })
        }
        if (!available) throw unsupported()
      }

      const command = `command rm -rf -- ${shellQuote(path)} 2>&1 && printf ${EXEC_DELETE_MARKER}`
      let output: string
      try {
        output = await connection.exec(command, signal)
      } catch (error) {
        if (signal?.aborted) throw error
        throw new ProviderError(ERROR_CODE.DELETE_ERROR, 'rm -rf failed', {
          serverMessage: error instanceof Error ? error.message : String(error),
        })
      }
      if (!output.includes(EXEC_DELETE_MARKER)) {
        const serverMessage = output.trim().slice(0, MAX_SERVER_MESSAGE_CHARS)
        throw new ProviderError(
          ERROR_CODE.DELETE_ERROR,
          'rm -rf failed',
          serverMessage === '' ? undefined : { serverMessage },
        )
      }
    },
  }
}

async function removePath(
  connection: SftpConnection,
  path: string,
  signal: AbortSignal | undefined,
): Promise<void> {
  assertRemovablePath(path)
  signal?.throwIfAborted()

  // 用 lstat：指向目录的软链接必须只删链接本身，不能递归到目标。
  const info = await connection.lstat(path, signal)
  if (info.kind !== 'directory') {
    await connection.unlink(path, signal)
    return
  }

  await removeDirectory(connection, path, signal)
}

async function removeFast(
  connection: SftpConnection,
  path: string,
  signal: AbortSignal | undefined,
  execDelete: ExecDelete,
): Promise<void> {
  assertRemovablePath(path)
  signal?.throwIfAborted()

  const info = await connection.lstat(path, signal)
  if (info.kind !== 'directory') {
    throw new ProviderError(ERROR_CODE.DELETE_ERROR, 'fast delete only supports directories')
  }

  await execDelete.remove(path, signal)
}

async function unlinkIfExists(
  connection: SftpConnection,
  path: string,
  signal: AbortSignal | undefined,
): Promise<void> {
  try {
    await connection.unlink(path, signal)
  } catch (error) {
    if (!(error instanceof ProviderError && error.code === ERROR_CODE.NOT_FOUND)) throw error
  }
}

async function isDirectory(
  connection: SftpConnection,
  path: string,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  try {
    const info = await connection.stat(path, signal)
    return info.kind === 'directory'
  } catch {
    return false
  }
}

/**
 * SFTPv3 没有「已存在」状态码：OpenSSH 把 EEXIST 折成 SSH_FX_FAILURE，和权限错误在
 * 状态码上无法区分。所以失败后回查一次目标，确认它已经是目录才当作成功。
 */
async function ensureDirectory(
  connection: SftpConnection,
  path: string,
  signal: AbortSignal | undefined,
): Promise<void> {
  try {
    await connection.mkdir(path, signal)
  } catch (error) {
    if (error instanceof ProviderError && error.code === ERROR_CODE.ALREADY_EXISTS) return
    if (signal?.aborted) throw error
    if (await isDirectory(connection, path, signal)) return
    throw error
  }
}

export function createSftpProvider(
  connection: SftpConnection,
  options: { hostVerifier?: (publicKey: Buffer) => boolean } = {},
): FileProvider {
  const execDelete = createExecDelete(connection)

  return {
    kind: 'sftp',
    capabilities: CAPABILITIES,

    connect: async (credentials, signal) => {
      execDelete.reset()
      const connectOptions = {
        ...(options.hostVerifier !== undefined ? { hostVerifier: options.hostVerifier } : {}),
        ...(signal !== undefined ? { signal } : {}),
      }
      await connection.connect(
        credentials,
        Object.keys(connectOptions).length > 0 ? connectOptions : undefined,
      )
    },

    disconnect: () => connection.disconnect(),
    ping: (signal) => connection.ping(signal),

    systemInfo: async (signal) => {
      const [probe, vfs] = await Promise.allSettled([
        connection.exec(SYSTEM_INFO_SCRIPT, signal),
        connection.statvfs('/', signal),
      ])
      signal?.throwIfAborted()

      const disk = vfs.status === 'fulfilled' ? toDiskUsage(vfs.value) : undefined
      const details: SystemInfoDetails =
        probe.status === 'fulfilled' ? parseSystemInfo(probe.value) : {}
      const sshVersion = connection.sshVersion()
      return {
        commandAccess: Object.keys(details).length > 0,
        ...details,
        ...(sshVersion !== undefined ? { sshVersion } : {}),
        ...(disk !== undefined ? { disk } : {}),
      }
    },

    list: async function* (path, opts) {
      const entries = await connection.list(path, opts.signal)
      for (const raw of entries) {
        opts.signal.throwIfAborted()
        yield toEntry(raw, path)
      }
    },

    stat: async (path, signal) => toEntry(await connection.stat(path, signal), getParentPath(path)),

    mkdir: async (path, opts) => {
      const normalized = normalizePath(path)
      if (!opts.recursive) {
        await connection.mkdir(normalized, opts.signal)
        return
      }

      const segments = normalized.split('/').filter(Boolean)
      const absolute = normalized.startsWith('/')
      let current = ''
      for (const segment of segments) {
        current = current ? `${current}/${segment}` : absolute ? `/${segment}` : segment
        await ensureDirectory(connection, current, opts.signal)
      }
    },

    remove: (path, signal) => removePath(connection, path, signal),
    removeFast: (path, signal) => removeFast(connection, path, signal, execDelete),

    rename: async (from, to, signal) => {
      try {
        await removePath(connection, to, signal)
      } catch (error) {
        if (!(error instanceof ProviderError && error.code === ERROR_CODE.NOT_FOUND)) throw error
      }
      await connection.rename(from, to, signal)
    },

    chmod: (path, mode, signal) => connection.chmod(path, mode, signal),

    openRead: async (path, opts): Promise<ReadHandle> => {
      const signal = opts.signal ?? new AbortController().signal
      const nodeStream = await connection.openRead(path, opts.start ?? 0, signal)
      return {
        stream: Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>,
        close: () => {
          nodeStream.destroy()
          return Promise.resolve()
        },
      }
    },

    openWrite: async (path, opts): Promise<WriteHandle> => {
      const signal = opts.signal ?? new AbortController().signal
      let exists = false
      try {
        await connection.stat(path, signal)
        exists = true
      } catch (error) {
        if (!(error instanceof ProviderError && error.code === ERROR_CODE.NOT_FOUND)) throw error
      }

      if (exists && !opts.overwrite) {
        throw new ProviderError(ERROR_CODE.ALREADY_EXISTS, `target exists: ${path}`)
      }

      const tempPath = remoteTempPath(path)
      const nodeStream = await connection.openWrite(tempPath, SFTP_OPEN_FLAG.EXCLUSIVE, signal)

      return {
        stream: Writable.toWeb(nodeStream) as WritableStream<Uint8Array>,
        commit: async () => {
          await finished(nodeStream)
          try {
            // SFTP v3 的 RENAME 不能覆盖已存在目标，覆盖写先删目标（与 provider.rename 一致）。
            if (exists) await unlinkIfExists(connection, path, signal)
            await connection.rename(tempPath, path, signal)
          } catch (error) {
            await connection.unlink(tempPath, signal).catch(() => {})
            throw error
          }
        },
        abort: async () => {
          nodeStream.destroy()
          await connection.unlink(tempPath, signal).catch(() => {})
        },
      }
    },
  }
}
