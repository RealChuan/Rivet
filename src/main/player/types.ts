import type { PlayerId } from '@shared/constants/index.js'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig } from '@shared/types/index.js'

export interface PlayerSessionContext {
  config: ConnectionConfig
  credentials: Credentials
}

export type PlayAddressHint =
  | { kind: 'tls-verify'; enabled: boolean }
  | { kind: 'sftp-verify'; enabled: boolean }
  | { kind: 'smb-domain'; domain: string }
  | { kind: 'sftp-private-key'; path: string }

export interface PlayAddress {
  url: string
  hints: PlayAddressHint[]
}

export type PlayPresign = (path: string, options: { expiresInSeconds: number }) => Promise<string>

export interface PlaylistContent {
  content: string
}

export interface BuildArgsInput {
  userArgs: readonly string[]
  addresses: readonly PlayAddress[]
  playlistPath: string
  startIndex: number
  /** 需要文件日志的播放器使用该路径接收命令行输出。 */
  outputLogPath?: string
}

export interface ExternalPlayerBackend {
  readonly id: PlayerId
  /** stdout/stderr 可直接捕获的播放器走 stdio，其余通过临时日志文件捕获。 */
  readonly output: 'stdio' | 'file'
  buildPlaylist(addresses: readonly PlayAddress[], startIndex: number): PlaylistContent
  buildArgs(input: BuildArgsInput): string[]
}
