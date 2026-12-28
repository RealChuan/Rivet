import { ERROR_CODE } from '@shared/constants/index.js'
import { joinPaths, normalizePath } from '@shared/utils/index.js'
import type { PlayAddress, PlayerSessionContext, PlayPresign } from './types.js'
import { ProviderError } from '../providers/errors.js'
import { sanitizeRemotePath } from '../utils/remote-path.js'

const PLAY_PRESIGN_TTL_SECONDS = 7 * 24 * 60 * 60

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

function buildWebdavAddress(context: PlayerSessionContext, path: string): PlayAddress {
  const { config, credentials } = context
  if (credentials.kind !== 'password') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'WebDAV requires password credentials')
  }
  const scheme = config.scheme ?? 'https'
  const basePath = normalizePath(config.basePath ?? '/')
  const fullPath = joinPaths(basePath, path)
  return {
    url: `${scheme}://${formatEncodedUserInfo(credentials.username, credentials.password)}@${formatHost(config.host)}:${config.port}${fullPath}`,
    hints:
      scheme === 'https' && config.rejectUnauthorized === false
        ? [{ kind: 'tls-verify', enabled: false }]
        : [],
  }
}

function buildSftpAddress(context: PlayerSessionContext, path: string): PlayAddress {
  const { config, credentials } = context
  if (credentials.kind === 'accessKey') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'SFTP requires username-based credentials')
  }
  const hints = [{ kind: 'sftp-verify', enabled: false }] as PlayAddress['hints']
  let secret: string | undefined
  if (credentials.kind === 'password') {
    secret = credentials.password
  } else if (credentials.kind === 'privateKey') {
    if (!credentials.privateKeyPath) {
      throw new ProviderError(ERROR_CODE.INVALID_CONFIG, 'SFTP private key path is required')
    }
    secret = credentials.passphrase
    hints.push({ kind: 'sftp-private-key', path: credentials.privateKeyPath })
  }
  const userInfo = formatRawUserInfo(credentials.username, secret)
  return {
    url: `sftp://${userInfo}@${formatHost(config.host)}:${config.port}${relativeUrlPath(path)}`,
    hints,
  }
}

function buildSmbAddress(context: PlayerSessionContext, path: string): PlayAddress {
  const { config, credentials } = context
  if (credentials.kind !== 'password') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'SMB requires password credentials')
  }
  const share = (config.share ?? '').replace(/^\/+/, '').replace(/\/+$/, '')
  if (share.length === 0) {
    throw new ProviderError(ERROR_CODE.INVALID_CONFIG, 'SMB share is required')
  }
  const hints =
    config.domain !== undefined && config.domain.length > 0
      ? [{ kind: 'smb-domain', domain: config.domain } as const]
      : []
  const sharePath = `/${share}${relativeUrlPath(path)}`
  return {
    url: `smb://${formatEncodedUserInfo(credentials.username, credentials.password)}@${formatHost(config.host)}${sharePath}`,
    hints,
  }
}

async function buildS3Address(
  context: PlayerSessionContext,
  path: string,
  presign: PlayPresign | undefined,
): Promise<PlayAddress> {
  if (context.credentials.kind !== 'accessKey') {
    throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'S3 requires access key credentials')
  }
  if (!presign) {
    throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'S3 presign is unavailable')
  }
  return {
    url: await presign(path, { expiresInSeconds: PLAY_PRESIGN_TTL_SECONDS }),
    hints: [],
  }
}

/**
 * 按连接配置与凭证构造中性的播放地址与协议事实（hints）。
 * 凭证按协议写入 URL；调用方负责不要把结果写入日志。
 */
export async function buildPlayAddress(
  context: PlayerSessionContext,
  remotePath: string,
  presign?: PlayPresign,
): Promise<PlayAddress> {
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

function formatHint(hint: PlayAddress['hints'][number]): string {
  switch (hint.kind) {
    case 'tls-verify':
      return `# tls-verify=${hint.enabled}`
    case 'sftp-verify':
      return `# sftp-verify=${hint.enabled}`
    case 'smb-domain':
      return `# smb-domain=${hint.domain}`
    case 'sftp-private-key':
      return `# sftp-private-key=${hint.path}`
  }
}

/** 复制播放地址的文本：首行 URL，后续每行一个协议事实注释，用户可自行删改。 */
export function formatPlayAddress(address: PlayAddress): string {
  return [address.url, ...address.hints.map(formatHint)].join('\n')
}
