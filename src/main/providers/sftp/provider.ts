import { Readable, Writable } from 'node:stream'
import { finished } from 'node:stream/promises'
import type { Capabilities, Entry, EntryKind } from '@shared/domain/entry.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { getParentPath, joinPaths, normalizePath } from '@shared/utils/index.js'
import type { FileProvider, ReadHandle, WriteHandle } from '../types.js'
import type { RawSftpEntry, SftpConnection } from './connection-types.js'
import { remoteTempPath } from '../../utils/temp-path.js'
import { ProviderError } from '../errors.js'
import { SFTP_OPEN_FLAG } from './connection-types.js'
import { createExecOps, shellQuote, type ExecOps } from './exec-ops.js'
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

/** 取消后清理远端临时文件的并发上限：不阻塞取消，也不挤占主传输通道。 */
const TEMP_CLEANUP_CONCURRENCY = 2

const EXEC_DELETE_MARKER = 'rivet-exec-delete-ok'
const EXEC_COPY_MARKER = 'rivet-exec-copy-ok'
const EXEC_MKDIR_MARKER = 'rivet-exec-mkdir-ok'

const DELETE_PROBE_FAILURE = {
  errorCode: ERROR_CODE.DELETE_ERROR,
  message: 'exec probe failed',
} as const
const DELETE_FAILURE = { errorCode: ERROR_CODE.DELETE_ERROR, message: 'rm -rf failed' } as const
const COPY_PROBE_FAILURE = {
  errorCode: ERROR_CODE.COPY_ERROR,
  message: 'exec probe failed',
} as const
const COPY_FAILURE = { errorCode: ERROR_CODE.COPY_ERROR, message: 'cp -a failed' } as const
const MKDIR_PROBE_FAILURE = {
  errorCode: ERROR_CODE.MKDIR_ERROR,
  message: 'exec probe failed',
} as const
const MKDIR_FAILURE = { errorCode: ERROR_CODE.MKDIR_ERROR, message: 'mkdir -p failed' } as const

function assertSafeShellPath(path: string): void {
  if (
    path === '' ||
    path === '/' ||
    path.endsWith('/') ||
    !path.startsWith('/') ||
    path.includes('\0') ||
    path.split('/').includes('..')
  ) {
    throw new ProviderError(ERROR_CODE.PATH_TRAVERSAL, `refusing to operate on path: ${path}`)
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

interface FastDelete {
  remove(path: string, signal: AbortSignal | undefined): Promise<void>
}

/**
 * exec 快路径：探测服务端是否允许命令执行，成功则用一次 `rm -rf` 把整棵树交给服务端本地删除。
 * 探测失败返回 `NOT_SUPPORTED`；命令失败返回 `DELETE_ERROR`；取消错误原样抛出。
 */
function createFastDelete(execOps: ExecOps): FastDelete {
  const unsupported = (): ProviderError =>
    new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'server does not allow command execution')

  return {
    remove: async (path, signal) => {
      if (!(await execOps.probe('rm', DELETE_PROBE_FAILURE, signal))) throw unsupported()

      const command = `command rm -rf -- ${shellQuote(path)} 2>&1 && printf ${EXEC_DELETE_MARKER}`
      await execOps.run(command, EXEC_DELETE_MARKER, DELETE_FAILURE, signal)
    },
  }
}

async function statIfExists(
  connection: SftpConnection,
  path: string,
  signal: AbortSignal | undefined,
): Promise<Entry | undefined> {
  try {
    return toEntry(await connection.stat(path, signal), getParentPath(path))
  } catch (error) {
    if (error instanceof ProviderError && error.code === ERROR_CODE.NOT_FOUND) return undefined
    throw error
  }
}

/**
 * exec 快路径：一条 `cp -a` 由服务端完成复制，省掉逐文件的 open/read/write 往返。
 * 目录用 `src/.` 复制内容，与流式递归的合并语义一致。
 */
async function copyFast(
  connection: SftpConnection,
  execOps: ExecOps,
  from: string,
  to: string,
  kind: EntryKind,
  signal: AbortSignal | undefined,
): Promise<void> {
  assertSafeShellPath(from)
  assertSafeShellPath(to)
  signal?.throwIfAborted()

  if (!(await execOps.probe('cp', COPY_PROBE_FAILURE, signal))) {
    throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'server does not allow command execution')
  }

  if (kind === 'directory') {
    const command = `mkdir -p -- ${shellQuote(to)} 2>&1 && cp -a -- ${shellQuote(from)}/. ${shellQuote(to)}/ 2>&1 && printf ${EXEC_COPY_MARKER}`
    await execOps.run(command, EXEC_COPY_MARKER, COPY_FAILURE, signal)
    return
  }

  // `cp -a src dst` 在 dst 是已存在目录时会复制「进」目录；显式拒绝，
  // 与流式路径失败而不是悄悄产生嵌套目录的行为一致。
  const existing = await statIfExists(connection, to, signal)
  if (existing?.kind === 'directory') {
    throw new ProviderError(ERROR_CODE.COPY_ERROR, `target is a directory: ${to}`)
  }

  const command = `cp -a -- ${shellQuote(from)} ${shellQuote(to)} 2>&1 && printf ${EXEC_COPY_MARKER}`
  try {
    await execOps.run(command, EXEC_COPY_MARKER, COPY_FAILURE, signal)
  } catch (error) {
    if (signal?.aborted) throw error
    // 目标原本不存在时，失败留下的半截文件由这里清掉；已存在的目标不删，
    // 避免把用户原文件一并抹掉。
    if (existing === undefined) await connection.unlink(to, signal).catch(() => {})
    throw error
  }
}

/**
 * 递归 mkdir 的快路径：一条 `mkdir -p` 完成。
 * 不可用时返回 false 交给逐段 SFTP 路径，错误也由回退路径产出，保持既有错误码。
 */
async function mkdirFast(
  execOps: ExecOps,
  path: string,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  if (!path.startsWith('/') || path.includes('\0')) return false

  let available: boolean
  try {
    available = await execOps.probe('mkdir', MKDIR_PROBE_FAILURE, signal)
  } catch (error) {
    if (signal?.aborted) throw error
    return false
  }
  if (!available) return false

  const command = `mkdir -p -- ${shellQuote(path)} 2>&1 && printf ${EXEC_MKDIR_MARKER}`
  try {
    await execOps.run(command, EXEC_MKDIR_MARKER, MKDIR_FAILURE, signal)
    return true
  } catch (error) {
    if (signal?.aborted) throw error
    return false
  }
}

async function removePath(
  connection: SftpConnection,
  path: string,
  signal: AbortSignal | undefined,
): Promise<void> {
  assertSafeShellPath(path)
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
  fastDelete: FastDelete,
): Promise<void> {
  assertSafeShellPath(path)
  signal?.throwIfAborted()

  const info = await connection.lstat(path, signal)
  if (info.kind !== 'directory') {
    throw new ProviderError(ERROR_CODE.DELETE_ERROR, 'fast delete only supports directories')
  }

  await fastDelete.remove(path, signal)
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
  const execOps = createExecOps(connection)
  const fastDelete = createFastDelete(execOps)
  // 取消/失败后的远端临时文件清理不阻塞任务收尾，按有界并发在后台删除。
  const tempCleanup = (() => {
    const queue: string[] = []
    const pending = new Set<string>()
    let active = 0
    const drain = (): void => {
      while (active < TEMP_CLEANUP_CONCURRENCY && queue.length > 0) {
        const path = queue.shift()
        if (path === undefined) return
        active += 1
        void connection
          .unlink(path)
          .catch(() => {})
          .finally(() => {
            active -= 1
            pending.delete(path)
            drain()
          })
      }
    }
    return (path: string): void => {
      if (pending.has(path)) return
      pending.add(path)
      queue.push(path)
      drain()
    }
  })()

  return {
    kind: 'sftp',
    capabilities: CAPABILITIES,

    connect: async (credentials, signal) => {
      execOps.reset()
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

      if (await mkdirFast(execOps, normalized, opts.signal)) return

      const segments = normalized.split('/').filter(Boolean)
      const absolute = normalized.startsWith('/')
      let current = ''
      for (const segment of segments) {
        current = current ? `${current}/${segment}` : absolute ? `/${segment}` : segment
        await ensureDirectory(connection, current, opts.signal)
      }
    },

    remove: (path, signal) => removePath(connection, path, signal),
    removeFast: (path, signal) => removeFast(connection, path, signal, fastDelete),
    copyFast: (from, to, kind, signal) => copyFast(connection, execOps, from, to, kind, signal),

    rename: async (from, to, signal) => {
      const source = normalizePath(from)
      const target = normalizePath(to)
      if (source === target) return
      const existing = await statIfExists(connection, target, signal)
      if (existing !== undefined) {
        throw new ProviderError(ERROR_CODE.ALREADY_EXISTS, `target exists: ${target}`)
      }
      await connection.rename(source, target, signal)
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
      let nodeStream: Writable
      try {
        nodeStream = await connection.openWrite(tempPath, SFTP_OPEN_FLAG.EXCLUSIVE, signal)
      } catch (error) {
        if (signal.aborted) tempCleanup(tempPath)
        throw error
      }
      // 提交/清理阶段一旦开始就不再响应外层取消信号，避免留下半完成状态或远端临时文件。
      const cleanupTemp = (): Promise<void> => {
        tempCleanup(tempPath)
        return Promise.resolve()
      }
      const moveTempIntoPlace = async (): Promise<void> => {
        try {
          await connection.rename(tempPath, path)
        } catch (error) {
          await cleanupTemp()
          throw error
        }
      }

      return {
        stream: Writable.toWeb(nodeStream) as WritableStream<Uint8Array>,
        commit: async () => {
          if (signal.aborted) {
            nodeStream.destroy()
            tempCleanup(tempPath)
            throw new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'upload aborted before commit')
          }
          await finished(nodeStream)
          if (!exists) {
            await moveTempIntoPlace()
            return
          }

          // SFTPv3 的 RENAME 不能覆盖已存在目标。先把旧目标挪到备份名，
          // 成功后再删除备份；中途失败则恢复旧目标，绝不先删原文件。
          const backupPath = remoteTempPath(path)
          try {
            await connection.rename(path, backupPath)
          } catch (error) {
            if (error instanceof ProviderError && error.code === ERROR_CODE.NOT_FOUND) {
              await moveTempIntoPlace()
              return
            }
            await cleanupTemp()
            throw error
          }

          try {
            await connection.rename(tempPath, path)
          } catch (error) {
            await connection.rename(backupPath, path).catch(() => {})
            await cleanupTemp()
            throw error
          }
          await connection.unlink(backupPath).catch(() => {})
        },
        abort: () => {
          nodeStream.destroy()
          tempCleanup(tempPath)
          return Promise.resolve()
        },
      }
    },
  }
}
