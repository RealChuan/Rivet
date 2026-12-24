import type { Credentials } from '@shared/domain/credentials.js'
import type { ConnectionConfig } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { joinPaths, normalizePath } from '@shared/utils/index.js'
import { ProviderError } from '../providers/errors.js'
import { sanitizeRemotePath } from '../utils/remote-path.js'

const MPV_PRESIGN_TTL_SECONDS = 7 * 24 * 60 * 60

export interface MpvSessionContext {
  config: ConnectionConfig
  credentials: Credentials
}

export interface MpvPlaybackAddress {
  url: string
  extraArgs: string[]
}

export type MpvPresign = (path: string, options: { expiresInSeconds: number }) => Promise<string>

function encodeComponent(value: string): string {
  try {
    return encodeURIComponent(value)
  } catch {
    throw new ProviderError(ERROR_CODE.PATH_ERROR, 'Value cannot be URL-encoded')
  }
}

function formatHost(host: string): string {
  if (host.includes(':') && !host.startsWith('[') && !host.endsWith(']')) {
    return `[${host}]`
  }
  return host
}

function formatEncodedUserInfo(username: string, secret?: string): string {
  const encodedUser = encodeComponent(username)
  if (secret === undefined || secret.length === 0) return encodedUser
  return `${encodedUser}:${encodeComponent(secret)}`
}

function formatRawUserInfo(username: string, secret?: string): string {
  if (secret === undefined || secret.length === 0) return username
  return `${username}:${secret}`
}

// 播放列表 URL 的路径保持原始值，不做二次百分号编码；转义/兼容交给播放器处理。

function relativeUrlPath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`
}

function buildWebdavAddress(context: MpvSessionContext, path: string): MpvPlaybackAddress {
  const { config, credentials } = context
  if (credentials.kind !== 'password') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'WebDAV requires password credentials')
  }
  const scheme = config.scheme ?? 'https'
  const basePath = normalizePath(config.basePath ?? '/')
  const fullPath = joinPaths(basePath, path)
  const extraArgs = config.rejectUnauthorized === false ? ['--tls-verify=no'] : []
  return {
    url: `${scheme}://${formatEncodedUserInfo(credentials.username, credentials.password)}@${formatHost(config.host)}:${config.port}${fullPath}`,
    extraArgs,
  }
}

function buildSftpAddress(context: MpvSessionContext, path: string): MpvPlaybackAddress {
  const { config, credentials } = context
  if (credentials.kind === 'accessKey') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'SFTP requires username-based credentials')
  }
  const extraArgs = ['--stream-lavf-o-append=verify=0']
  let secret: string | undefined
  if (credentials.kind === 'password') {
    secret = credentials.password
  } else if (credentials.kind === 'privateKey') {
    if (!credentials.privateKeyPath) {
      throw new ProviderError(ERROR_CODE.INVALID_CONFIG, 'SFTP private key path is required')
    }
    secret = credentials.passphrase
    extraArgs.push(`--stream-lavf-o-append=private_key=${credentials.privateKeyPath}`)
  }
  const userInfo = formatRawUserInfo(credentials.username, secret)
  return {
    url: `sftp://${userInfo}@${formatHost(config.host)}:${config.port}${relativeUrlPath(path)}`,
    extraArgs,
  }
}

function buildSmbAddress(context: MpvSessionContext, path: string): MpvPlaybackAddress {
  const { config, credentials } = context
  if (credentials.kind !== 'password') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'SMB requires password credentials')
  }
  const share = (config.share ?? '').replace(/^\/+/, '').replace(/\/+$/, '')
  if (share.length === 0) {
    throw new ProviderError(ERROR_CODE.INVALID_CONFIG, 'SMB share is required')
  }
  const extraArgs =
    config.domain !== undefined && config.domain.length > 0
      ? [`--stream-lavf-o-append=workgroup=${config.domain}`]
      : []
  const sharePath = `/${share}${relativeUrlPath(path)}`
  return {
    url: `smb://${formatEncodedUserInfo(credentials.username, credentials.password)}@${formatHost(config.host)}${sharePath}`,
    extraArgs,
  }
}

async function buildS3Address(
  context: MpvSessionContext,
  path: string,
  presign: MpvPresign | undefined,
): Promise<MpvPlaybackAddress> {
  if (context.credentials.kind !== 'accessKey') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'S3 requires access key credentials')
  }
  if (!presign) {
    throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'S3 presign is unavailable')
  }
  return {
    url: await presign(path, { expiresInSeconds: MPV_PRESIGN_TTL_SECONDS }),
    extraArgs: [],
  }
}

/**
 * 按连接配置与凭证构造 mpv 可直连的播放地址与必要启动参数。
 * 凭证按协议写入 URL/参数；调用方负责不要把结果写入日志。
 */
export async function buildMpvAddress(
  context: MpvSessionContext,
  remotePath: string,
  presign?: MpvPresign,
): Promise<MpvPlaybackAddress> {
  const path = sanitizeRemotePath(remotePath)
  switch (context.config.protocol) {
    case 'webdav':
      return buildWebdavAddress(context, path)
    case 'sftp':
      return buildSftpAddress(context, path)
    case 'smb':
      return buildSmbAddress(context, path)
    case 's3':
      return buildS3Address(context, path, presign)
    default:
      throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'Unsupported playback protocol')
  }
}

/** 复制播放地址的文本形式：首行 URL，后续每行一个必要附加参数。 */
export function formatMpvAddress(address: MpvPlaybackAddress): string {
  return [address.url, ...address.extraArgs].join('\n')
}
