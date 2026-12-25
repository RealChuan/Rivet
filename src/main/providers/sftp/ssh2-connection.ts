import type { Readable, Writable } from 'node:stream'
import type { Credentials } from '@shared/domain/credentials.js'
import type { EntryKind } from '@shared/domain/entry.js'
import type { ErrorCode } from '@shared/domain/error.js'
import type { ConnectionConfig } from '@shared/types/index.js'
import { ERROR_CODE, TIMEOUTS } from '@shared/constants/index.js'
import { pathBasename } from '@shared/utils/index.js'
import type {
  RawSftpEntry,
  SftpConnectOptions,
  SftpConnection,
  SftpOpenFlag,
  SftpStatVfs,
} from './connection-types.js'
import { logger } from '../../utils/index.js'
import { ProviderError } from '../errors.js'
import { buildSshAuthConfig, mapSshAuthError } from './auth.js'
import { SFTP_OPEN_FLAG } from './connection-types.js'
import { createPipelinedReadStream, createPipelinedWriteStream } from './pipelined-streams.js'
import { ssh2 } from './ssh2-module.js'

export interface Ssh2Stats {
  isDirectory(): boolean
  isFile(): boolean
  isSymbolicLink(): boolean
  size: number
  mtime: number
  mode: number
}

export interface Ssh2DirEntry {
  filename: string
  longname: string
  attrs: Ssh2Stats
}

/** `statvfs@openssh.com` 响应，字段与 OpenSSH 的 statvfs(2) 一致。 */
export interface Ssh2StatVfs {
  f_bsize: number
  f_frsize: number
  f_blocks: number
  f_bfree: number
  f_bavail: number
}

export interface Ssh2SftpPort {
  readdir(path: string, callback: (error: Error | undefined, entries: Ssh2DirEntry[]) => void): void
  stat(path: string, callback: (error: Error | undefined, attrs: Ssh2Stats) => void): void
  lstat(path: string, callback: (error: Error | undefined, attrs: Ssh2Stats) => void): void
  mkdir(path: string, callback: (error?: Error | null) => void): void
  rmdir(path: string, callback: (error?: Error | null) => void): void
  unlink(path: string, callback: (error?: Error | null) => void): void
  rename(from: string, to: string, callback: (error?: Error | null) => void): void
  chmod(path: string, mode: number, callback: (error?: Error | null) => void): void
  ext_openssh_statvfs(
    path: string,
    callback: (error: Error | undefined, fsInfo: Ssh2StatVfs | undefined) => void,
  ): void
  open(
    path: string,
    flags: SftpOpenFlag,
    mode: number,
    callback: (error: Error | null | undefined, handle: Buffer) => void,
  ): void
  read(
    handle: Buffer,
    buffer: Buffer,
    offset: number,
    length: number,
    position: number,
    callback: (error: Error | null | undefined, bytesRead: number) => void,
  ): void
  write(
    handle: Buffer,
    buffer: Buffer,
    offset: number,
    length: number,
    position: number,
    callback: (error?: Error | null) => void,
  ): void
  close(handle: Buffer, callback: (error?: Error | null) => void): void
}

export interface Ssh2ExecStreamPort {
  on(event: 'data', listener: (chunk: Buffer) => void): void
  on(event: 'close', listener: () => void): void
  on(event: 'error', listener: (error: Error) => void): void
  close(): void
}

export interface Ssh2ClientPort {
  on(event: 'ready', listener: () => void): void
  on(event: 'error', listener: (error: Error) => void): void
  removeListener(event: 'ready', listener: () => void): void
  removeListener(event: 'error', listener: (error: Error) => void): void
  connect(options: Record<string, unknown>): void
  end(): void
  sftp(callback: (error: Error | undefined, sftp: Ssh2SftpPort) => void): void
  exec(
    command: string,
    callback: (error: Error | undefined, channel: Ssh2ExecStreamPort) => void,
  ): void
  /** ssh2 的私有字段：握手完成后是服务端标识，例如 OpenSSH_8.4p1。 */
  readonly _remoteVer?: string | undefined
}

/** ssh2 把 SFTP 状态码放在 `error.code`（数值），这里只映射语义稳定且可区分的几个。 */
const SFTP_STATUS = {
  NO_SUCH_FILE: 2,
  PERMISSION_DENIED: 3,
  OP_UNSUPPORTED: 8,
} as const

/** ssh2 在服务端未声明 `statvfs@openssh.com` 时同步抛出这句固定文案。 */
const UNSUPPORTED_EXTENSION_MESSAGE = 'Server does not support this extended request'

function mapSftpStatus(error: Error, fallback: ErrorCode): ErrorCode {
  const status = 'code' in error && typeof error.code === 'number' ? error.code : undefined
  if (status === SFTP_STATUS.NO_SUCH_FILE) return ERROR_CODE.NOT_FOUND
  if (status === SFTP_STATUS.PERMISSION_DENIED) return ERROR_CODE.PERMISSION_DENIED
  if (status === SFTP_STATUS.OP_UNSUPPORTED) return ERROR_CODE.NOT_SUPPORTED
  return fallback
}

/** 上传文件的默认权限位（rw-r--r--），服务端 umask 可能再收窄。 */
const UPLOAD_FILE_MODE = 0o644

/** 系统信息只读取几个小文件；超过这个长度的输出按截断处理，避免占用内存。 */
const MAX_EXEC_OUTPUT_CHARS = 64 * 1024

const MODE_BITS = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx'] as const

function formatMode(mode: number): string {
  return `${MODE_BITS[(mode >> 6) & 7]}${MODE_BITS[(mode >> 3) & 7]}${MODE_BITS[mode & 7]}`
}

function kindOf(attrs: Ssh2Stats): EntryKind {
  if (attrs.isSymbolicLink()) return 'symlink'
  if (attrs.isDirectory()) return 'directory'
  return 'file'
}

function ownerOf(longname: string): string {
  const parts = longname.split(/\s+/)
  return parts.length >= 4 ? (parts[2] ?? '') : ''
}

function toRaw(name: string, attrs: Ssh2Stats, longname = ''): RawSftpEntry {
  return {
    name,
    kind: kindOf(attrs),
    size: attrs.size,
    mtime: attrs.mtime * 1000,
    permissions: formatMode(attrs.mode),
    mode: attrs.mode,
    owner: ownerOf(longname),
  }
}

/**
 * ssh2 的唯一调用面。provider 只依赖 SftpConnection 端口，测试可注入 fake client。
 */
export class Ssh2SftpConnection implements SftpConnection {
  private readonly config: ConnectionConfig
  private readonly deps: { createClient?: () => Ssh2ClientPort }
  private client: Ssh2ClientPort | undefined
  private sftp: Ssh2SftpPort | undefined
  private remoteVersion: string | undefined

  constructor(config: ConnectionConfig, deps: { createClient?: () => Ssh2ClientPort } = {}) {
    this.config = config
    this.deps = deps
  }

  private requireSftp(): Ssh2SftpPort {
    if (!this.sftp) throw new ProviderError(ERROR_CODE.CONN_FAILED, 'SFTP channel is not ready')
    return this.sftp
  }

  private call<T>(
    code: ErrorCode,
    invoke: (callback: (error?: Error | null, result?: T) => void) => void,
    signal?: AbortSignal,
  ): Promise<T> {
    if (signal?.aborted) {
      return Promise.reject(new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'request aborted'))
    }
    return new Promise<T>((resolve, reject) => {
      let settled = false
      const cleanup = (): void => {
        signal?.removeEventListener('abort', onAbort)
      }
      const onAbort = (): void => {
        if (settled) return
        settled = true
        cleanup()
        reject(new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'request aborted'))
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      try {
        invoke((error, result) => {
          if (settled) return
          settled = true
          cleanup()
          if (error) {
            reject(
              new ProviderError(mapSftpStatus(error, code), error.message, {
                serverMessage: error.message,
              }),
            )
            return
          }
          resolve(result as T)
        })
      } catch (error) {
        if (settled) return
        settled = true
        cleanup()
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  async connect(credentials: Credentials, opts?: SftpConnectOptions): Promise<void> {
    const auth = await buildSshAuthConfig(credentials)
    const client: Ssh2ClientPort = this.deps.createClient?.() ?? new ssh2.Client()
    this.client = client

    const connectOptions: Record<string, unknown> = {
      host: this.config.host,
      port: this.config.port,
      username: auth.username,
      ...(auth.password !== undefined ? { password: auth.password } : {}),
      ...(auth.privateKey !== undefined ? { privateKey: auth.privateKey } : {}),
      ...(auth.passphrase !== undefined ? { passphrase: auth.passphrase } : {}),
      ...(auth.agent !== undefined ? { agent: auth.agent } : {}),
      readyTimeout: TIMEOUTS.SSH_HANDSHAKE,
      ...(opts?.hostVerifier !== undefined ? { hostVerifier: opts.hostVerifier } : {}),
    }

    const signal = opts?.signal
    try {
      await new Promise<void>((resolve, reject) => {
        // ssh2 原样转发 socket 错误，'error' 漏接就是 uncaughtException；
        // 只挂一个监听器按阶段分流，cleanup 不摘它。
        let ready = false
        const onError = (error: Error): void => {
          if (!ready) {
            cleanup()
            const mapped = mapSshAuthError(error, credentials.kind)
            reject(new ProviderError(mapped.code, mapped.message, mapped.detail))
            return
          }
          if (!this.sftp) return
          this.sftp = undefined
          logger.warn('SFTP connection lost', { message: error.message })
        }
        const onReady = (): void => {
          ready = true
          this.remoteVersion = client._remoteVer
          cleanup()
          resolve()
        }
        const onAbort = (): void => {
          cleanup()
          client.end()
          reject(new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'connection aborted'))
        }
        const cleanup = (): void => {
          client.removeListener('ready', onReady)
          signal?.removeEventListener('abort', onAbort)
        }

        client.on('ready', onReady)
        client.on('error', onError)
        signal?.addEventListener('abort', onAbort, { once: true })
        client.connect(connectOptions)
      })

      this.sftp = await new Promise<Ssh2SftpPort>((resolve, reject) => {
        client.sftp((error, sftp) => {
          if (error) {
            reject(new ProviderError(ERROR_CODE.CONN_FAILED, error.message))
            return
          }
          resolve(sftp)
        })
      })
    } catch (error) {
      this.client = undefined
      this.sftp = undefined
      this.remoteVersion = undefined
      client.end()
      throw error
    }
  }

  disconnect(): Promise<void> {
    this.client?.end()
    this.client = undefined
    this.sftp = undefined
    this.remoteVersion = undefined
    return Promise.resolve()
  }

  sshVersion(): string | undefined {
    return this.remoteVersion
  }

  ping(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    return this.call<void>(
      ERROR_CODE.PING_ERROR,
      (callback) => {
        this.requireSftp().stat('/', (error) => callback(error))
      },
      signal,
    )
  }

  statvfs(path: string, signal?: AbortSignal): Promise<SftpStatVfs | null> {
    signal?.throwIfAborted()
    return new Promise<SftpStatVfs | null>((resolve, reject) => {
      const fail = (error: Error): void => {
        if (error.message === UNSUPPORTED_EXTENSION_MESSAGE) {
          resolve(null)
          return
        }
        reject(
          new ProviderError(mapSftpStatus(error, ERROR_CODE.PING_ERROR), error.message, {
            serverMessage: error.message,
          }),
        )
      }

      try {
        this.requireSftp().ext_openssh_statvfs(path, (error, fsInfo) => {
          if (error) {
            fail(error)
            return
          }
          if (!fsInfo) {
            resolve(null)
            return
          }
          resolve({
            blockSize: fsInfo.f_bsize,
            fragmentSize: fsInfo.f_frsize,
            blocks: fsInfo.f_blocks,
            freeBlocks: fsInfo.f_bfree,
            availableBlocks: fsInfo.f_bavail,
          })
        })
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  /**
   * 固定命令通道：系统信息探测与受控删除快路径共用，调用方只传自己构造的命令。
   * 通道被服务端拒绝、命令不存在或输出为空都交给上层判定为「不可用」，这里只处理传输层错误。
   */
  exec(command: string, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted()
    const client = this.client
    if (!client) {
      return Promise.reject(
        new ProviderError(ERROR_CODE.CONN_FAILED, 'SSH connection is not ready'),
      )
    }

    return new Promise<string>((resolve, reject) => {
      let settled = false
      let output = ''
      let channel: Ssh2ExecStreamPort | undefined

      const cleanup = (): void => {
        signal?.removeEventListener('abort', onAbort)
      }
      const finish = (error?: Error): void => {
        if (settled) return
        settled = true
        cleanup()
        if (error) reject(error)
        else resolve(output)
      }
      const onAbort = (): void => {
        channel?.close()
        finish(new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'system info probe aborted'))
      }

      signal?.addEventListener('abort', onAbort, { once: true })

      try {
        client.exec(command, (error, stream) => {
          if (error) {
            finish(new ProviderError(ERROR_CODE.PING_ERROR, error.message))
            return
          }
          channel = stream
          if (signal?.aborted) {
            onAbort()
            return
          }

          stream.on('data', (chunk) => {
            if (output.length >= MAX_EXEC_OUTPUT_CHARS) return
            output += chunk.toString('utf8')
            if (output.length >= MAX_EXEC_OUTPUT_CHARS) {
              output = output.slice(0, MAX_EXEC_OUTPUT_CHARS)
              stream.close()
            }
          })
          stream.on('close', () => finish())
          stream.on('error', (streamError) => {
            finish(new ProviderError(ERROR_CODE.PING_ERROR, streamError.message))
          })
        })
      } catch (error) {
        finish(
          new ProviderError(
            ERROR_CODE.PING_ERROR,
            error instanceof Error ? error.message : String(error),
          ),
        )
      }
    })
  }

  async list(path: string, signal?: AbortSignal): Promise<RawSftpEntry[]> {
    signal?.throwIfAborted()
    const entries = await this.call<Ssh2DirEntry[]>(
      ERROR_CODE.LIST_ERROR,
      (callback) => {
        this.requireSftp().readdir(path, (error, result) => callback(error, result))
      },
      signal,
    )
    return entries.map((entry) => toRaw(entry.filename, entry.attrs, entry.longname))
  }

  async stat(path: string, signal?: AbortSignal): Promise<RawSftpEntry> {
    signal?.throwIfAborted()
    const attrs = await this.call<Ssh2Stats>(
      ERROR_CODE.LIST_ERROR,
      (callback) => {
        this.requireSftp().stat(path, (error, result) => callback(error, result))
      },
      signal,
    )
    return toRaw(pathBasename(path), attrs)
  }

  async lstat(path: string, signal?: AbortSignal): Promise<RawSftpEntry> {
    signal?.throwIfAborted()
    const attrs = await this.call<Ssh2Stats>(
      ERROR_CODE.LIST_ERROR,
      (callback) => {
        this.requireSftp().lstat(path, (error, result) => callback(error, result))
      },
      signal,
    )
    return toRaw(pathBasename(path), attrs)
  }

  async mkdir(path: string, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    await this.call<void>(
      ERROR_CODE.MKDIR_ERROR,
      (callback) => {
        this.requireSftp().mkdir(path, callback)
      },
      signal,
    )
  }

  async rmdir(path: string, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    await this.call<void>(
      ERROR_CODE.DELETE_ERROR,
      (callback) => {
        this.requireSftp().rmdir(path, callback)
      },
      signal,
    )
  }

  async unlink(path: string, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    await this.call<void>(
      ERROR_CODE.DELETE_ERROR,
      (callback) => {
        this.requireSftp().unlink(path, callback)
      },
      signal,
    )
  }

  async rename(from: string, to: string, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    await this.call<void>(
      ERROR_CODE.RENAME_ERROR,
      (callback) => {
        this.requireSftp().rename(from, to, callback)
      },
      signal,
    )
  }

  async chmod(path: string, mode: number, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    await this.call<void>(
      ERROR_CODE.INVALID_STATE,
      (callback) => {
        this.requireSftp().chmod(path, mode, callback)
      },
      signal,
    )
  }

  async openRead(path: string, start: number, signal: AbortSignal): Promise<Readable> {
    signal.throwIfAborted()
    const sftp = this.requireSftp()
    const handle = await this.call<Buffer>(
      ERROR_CODE.DOWNLOAD_ERROR,
      (callback) => {
        sftp.open(path, SFTP_OPEN_FLAG.READ, 0, (error, opened) => {
          if (error) {
            callback(error)
            return
          }
          if (signal.aborted) {
            sftp.close(opened, () => {})
            callback(new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'open aborted'))
            return
          }
          callback(undefined, opened)
        })
      },
      signal,
    )
    const stream = createPipelinedReadStream(sftp, handle, start)
    if (signal.aborted) stream.destroy()
    else signal.addEventListener('abort', () => stream.destroy(), { once: true })
    return stream
  }

  async openWrite(path: string, flags: SftpOpenFlag, signal: AbortSignal): Promise<Writable> {
    signal.throwIfAborted()
    const sftp = this.requireSftp()
    const handle = await this.call<Buffer>(
      ERROR_CODE.UPLOAD_ERROR,
      (callback) => {
        sftp.open(path, flags, UPLOAD_FILE_MODE, (error, opened) => {
          if (error) {
            callback(error)
            return
          }
          if (signal.aborted) {
            sftp.close(opened, () => {
              if (flags === SFTP_OPEN_FLAG.EXCLUSIVE) sftp.unlink(path, () => {})
            })
            callback(new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'open aborted'))
            return
          }
          callback(undefined, opened)
        })
      },
      signal,
    )
    const stream = createPipelinedWriteStream(sftp, handle)
    if (signal.aborted) stream.destroy()
    else signal.addEventListener('abort', () => stream.destroy(), { once: true })
    return stream
  }
}
