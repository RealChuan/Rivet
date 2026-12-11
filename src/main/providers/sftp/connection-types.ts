import type { Readable, Writable } from 'node:stream'
import type { Credentials } from '@shared/domain/credentials.js'
import type { EntryKind } from '@shared/domain/entry.js'

export interface RawSftpEntry {
  name: string
  kind: EntryKind
  size: number
  mtime: number
  permissions?: string
  mode?: number
  owner?: string
}

export interface SftpConnectOptions {
  signal?: AbortSignal
  hostVerifier?: (publicKey: Buffer) => boolean
}

/**
 * `statvfs@openssh.com` 的原始字段，单位是块。
 * 块大小优先用 `fragmentSize`（POSIX 的 f_frsize），服务端给 0 时退回 `blockSize`。
 */
export interface SftpStatVfs {
  blockSize: number
  fragmentSize: number
  blocks: number
  freeBlocks: number
  availableBlocks: number
}

/** SFTP 打开模式：`r` 只读，`w` 覆盖创建，`wx` 只在目标不存在时创建。 */
export const SFTP_OPEN_FLAG = {
  READ: 'r',
  WRITE: 'w',
  EXCLUSIVE: 'wx',
} as const

export type SftpOpenFlag = (typeof SFTP_OPEN_FLAG)[keyof typeof SFTP_OPEN_FLAG]

/**
 * ssh2 调用面收窄到这里。provider 只依赖这个端口，测试用 fake 实现。
 */
export interface SftpConnection {
  connect(credentials: Credentials, opts?: SftpConnectOptions): Promise<void>
  disconnect(): Promise<void>
  ping(signal?: AbortSignal): Promise<void>

  list(path: string, signal?: AbortSignal): Promise<RawSftpEntry[]>
  stat(path: string, signal?: AbortSignal): Promise<RawSftpEntry>
  /** 不跟随符号链接；递归删除用它判断根节点，避免删进链接目标。 */
  lstat(path: string, signal?: AbortSignal): Promise<RawSftpEntry>
  mkdir(path: string, signal?: AbortSignal): Promise<void>
  rmdir(path: string, signal?: AbortSignal): Promise<void>
  unlink(path: string, signal?: AbortSignal): Promise<void>
  rename(from: string, to: string, signal?: AbortSignal): Promise<void>
  chmod(path: string, mode: number, signal?: AbortSignal): Promise<void>

  /** 卷级容量；服务端没有 OpenSSH 扩展时返回 null。 */
  statvfs(path: string, signal?: AbortSignal): Promise<SftpStatVfs | null>

  /** 执行固定只读命令并返回 stdout；只供系统信息探测使用。 */
  exec(command: string, signal?: AbortSignal): Promise<string>

  /** 握手阶段拿到的 SSH 服务端标识，例如 OpenSSH_8.4p1。 */
  sshVersion(): string | undefined

  openRead(path: string, start: number, signal: AbortSignal): Promise<Readable>
  openWrite(path: string, flags: SftpOpenFlag, signal: AbortSignal): Promise<Writable>
}
