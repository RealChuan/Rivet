import crypto from 'node:crypto'
import type { Credentials } from '@shared/domain/credentials.js'
import type { ProviderKind } from '@shared/domain/entry.js'
import type { ErrorCode } from '@shared/domain/error.js'
import { ERROR_CODE, FILE_TYPE, MAX_LIST_ENTRIES, TIMEOUTS } from '@shared/constants/index.js'
import { EVENT_CHANNEL } from '@shared/contract/events.contract.js'
import { createAppError, toAppError } from '@shared/domain/error.js'
import {
  type BatchOperationFailure,
  type ConnectionConfig,
  type ConnectRequest,
  type CopyMoveItem,
  createErrorInfo,
  err,
  type ErrorInfo,
  type FileInfo,
  type FolderStatsProgress,
  type HostKeyErrorDetail,
  type ListBucketsRequest,
  ok,
  type OperationResult,
  type Result,
  type SystemInfo,
} from '@shared/types/index.js'
import { getParentPath, joinPaths } from '@shared/utils/index.js'
import type { FileProvider } from '../providers/types.js'
import { sendToMainWindow, type EventChannel } from '../app/main-window.js'
import { requestRegistry, type RequestRegistry } from '../ipc/request-registry.js'
import { ProviderError } from '../providers/errors.js'
import { createProvider, type ProviderFactoryOptions } from '../providers/registry.js'
import { listBuckets as listS3Buckets } from '../providers/s3/client.js'
import { sessionCredentials } from '../providers/session-credentials.js'
import {
  providerSessionRegistry,
  type SessionHandle,
  type SessionRegistry,
} from '../providers/session-registry.js'
import { parseHostPublicKey } from '../providers/sftp/host-key.js'
import {
  deleteConnectionSecret,
  getConnection,
  getConnectionSecret,
  saveConnectionSecret,
} from '../stores/connections-repository.js'
import { getKnownHost } from '../stores/known-hosts.js'
import { generateSessionId, logger } from '../utils/index.js'
import { sanitizeRemotePath } from '../utils/remote-path.js'
import { toFileInfo } from './entry-mapper.js'
import { calculateFolderStats as collectFolderStats } from './folder-stats.js'
import { copyRemoteEntry } from './remote-copy.js'

export interface ProtocolServiceOptions {
  sessions: SessionRegistry
  requests: RequestRegistry
  createProvider: (kind: ProviderKind, options: ProviderFactoryOptions) => FileProvider
  getConnection: (connectionId: string) => ConnectionConfig | undefined
  getConnectionSecret: (connectionId: string) => Promise<Result<string | undefined, ErrorInfo>>
  saveConnectionSecret: (
    connectionId: string,
    plain: string,
  ) => Promise<Result<{ stored: boolean }, ErrorInfo>>
  deleteConnectionSecret: (connectionId: string) => void
  hasActiveTasks?: (sessionId: string) => boolean
}

type HostKeyCapture =
  | { status: 'ok' }
  | { status: 'unknown'; detail?: HostKeyErrorDetail }
  | { status: 'mismatch'; detail: HostKeyErrorDetail }
  | { status: 'error'; error: ErrorInfo }

function isAbortError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if (error.name === 'AbortError') return true
  return 'code' in error && error.code === ERROR_CODE.REQUEST_ABORTED
}

/** 文件夹统计进度推送的最小间隔；完成/取消终态不受此限制。 */
const FOLDER_STATS_PROGRESS_THROTTLE_MS = 200

async function runBatchItems<T>(
  items: readonly T[],
  signal: AbortSignal,
  fallback: ErrorCode,
  getPath: (item: T) => string,
  run: (item: T) => Promise<void>,
): Promise<BatchOperationFailure[]> {
  const failures: BatchOperationFailure[] = []
  for (const item of items) {
    signal.throwIfAborted()
    try {
      await run(item)
    } catch (error) {
      if (signal.aborted || isAbortError(error)) throw error
      failures.push({ path: getPath(item), error: toErrorInfo(error, fallback) })
    }
  }
  return failures
}

/** 必须要有秘密才能认证的形态；私钥口令与 agent 允许为空。 */
function requiresSecret(config: Pick<ConnectionConfig, 'authKind'>): boolean {
  const kind = config.authKind ?? 'password'
  return kind === 'password' || kind === 'accessKey'
}

/**
 * 已存秘密只允许用于「同一条连接、同一个目标」。主机、协议、端口、用户名、
 * 认证方式、TLS 校验等任一变化都必须重新输入，防止渲染层引导主进程把密码发往别处。
 */
function credentialTargetKey(config: ConnectionConfig): string {
  return JSON.stringify([
    config.protocol,
    config.host,
    config.port,
    config.username,
    config.authKind ?? 'password',
    config.privateKeyPath ?? null,
    config.scheme ?? null,
    config.rejectUnauthorized ?? null,
    config.share ?? null,
    config.domain ?? null,
    config.region ?? null,
    config.pathStyle ?? null,
  ])
}

function sameCredentialTarget(
  stored: ConnectionConfig | undefined,
  requested: ConnectionConfig,
): boolean {
  return stored !== undefined && credentialTargetKey(stored) === credentialTargetKey(requested)
}

/**
 * 协议门面：只依赖 `FileProvider`，取消/超时全部交给 `RequestRegistry`。
 * 会话表按 `sessionId → provider` 存储，协议差异只存在于 provider 内部。
 */
export class ProtocolService {
  private readonly options: ProtocolServiceOptions
  private hasActiveTasksFn: (sessionId: string) => boolean
  private sessionOpenedHandler: (() => void) | undefined
  private sessionClosedHandler: (sessionId: string) => void = () => undefined

  constructor(options: ProtocolServiceOptions) {
    this.options = options
    this.hasActiveTasksFn = options.hasActiveTasks ?? (() => false)
  }

  setHasActiveTasksChecker(fn: (sessionId: string) => boolean): void {
    this.hasActiveTasksFn = fn
  }

  setSessionOpenedHandler(fn: (() => void) | undefined): void {
    this.sessionOpenedHandler = fn
  }

  /** 会话关闭后清理残留传输任务；由 services/index.ts 注入，避免反向依赖。 */
  setSessionClosedHandler(fn: (sessionId: string) => void): void {
    this.sessionClosedHandler = fn
  }

  private send(channel: string, data: unknown): void {
    sendToMainWindow(channel as EventChannel, data)
  }

  private success<T>(_requestId: string, value: T): Result<T> {
    return ok(value)
  }

  private failure<T>(_requestId: string, error: ErrorInfo): Result<T> {
    return err(error)
  }

  private getSession(sessionId: string): SessionHandle | undefined {
    return this.options.sessions.get(sessionId)
  }

  private buildCredentials(config: ConnectionConfig, secret: string | undefined): Credentials {
    switch (config.authKind ?? 'password') {
      case 'password': {
        if (!secret) {
          throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'Password is required for connection')
        }
        return { kind: 'password', username: config.username, password: secret }
      }

      case 'privateKey': {
        if (!config.privateKeyPath) {
          throw new ProviderError(
            ERROR_CODE.INVALID_CONFIG,
            'privateKeyPath is required for privateKey authentication',
          )
        }
        return {
          kind: 'privateKey',
          username: config.username,
          privateKeyPath: config.privateKeyPath,
          ...(secret ? { passphrase: secret } : {}),
        }
      }

      case 'agent':
        return {
          kind: 'agent',
          username: config.username,
          ...(config.agentPath !== undefined ? { agentPath: config.agentPath } : {}),
        }

      case 'accessKey': {
        if (config.username === '') {
          throw new ProviderError(ERROR_CODE.INVALID_CONFIG, 'Access Key ID is required')
        }
        if (!secret) {
          throw new ProviderError(ERROR_CODE.AUTH_ERROR, 'Secret Access Key is required')
        }
        return { kind: 'accessKey', accessKeyId: config.username, secretAccessKey: secret }
      }
    }
  }

  async connect(
    request: ConnectRequest,
    requestId: string = crypto.randomUUID(),
  ): Promise<Result<OperationResult>> {
    const { connection: config, secret: providedSecret, saveSecret } = request
    const capture: { current: HostKeyCapture | null } = { current: null }
    let provider: FileProvider | undefined

    try {
      // 整段都进 RequestRegistry，而不是只包 connect：取消只查这张表，查不到就丢弃。
      // 若登记发生在读秘密之后，用户在那段窗口点取消会被丢掉，连接却照常注册成会话。
      const tracked = await this.options.requests.run(
        { requestId, timeoutMs: TIMEOUTS.CONNECT },
        async (signal) => {
          const storedConfig = this.options.getConnection(config.id)
          const storedTargetMatches = sameCredentialTarget(storedConfig, config)
          const provided =
            providedSecret !== undefined && providedSecret.length > 0 ? providedSecret : undefined
          let secret = provided

          if (secret === undefined) {
            if (storedTargetMatches) {
              const stored = await this.options.getConnectionSecret(config.id)
              if (!stored.success) {
                if (requiresSecret(config)) {
                  throw new ProviderError(
                    stored.error.code,
                    stored.error.message,
                    stored.error.detail,
                  )
                }
              } else {
                secret = stored.value
              }
            }
            if (secret === undefined && requiresSecret(config)) {
              throw new ProviderError(
                ERROR_CODE.AUTH_ERROR,
                'Credentials are required for this connection target',
              )
            }
          }

          const credentials = this.buildCredentials(config, secret)

          const hostVerifier =
            config.protocol === 'sftp'
              ? (publicKey: Buffer): boolean => {
                  try {
                    const parsed = parseHostPublicKey(publicKey)
                    const known = getKnownHost(config.host, config.port, parsed.algorithm)
                    if (!known.success) {
                      capture.current = { status: 'error', error: known.error }
                      return false
                    }
                    if (!known.value) {
                      capture.current = {
                        status: 'unknown',
                        detail: {
                          host: config.host,
                          port: config.port,
                          algorithm: parsed.algorithm,
                          fingerprint: parsed.fingerprint,
                        },
                      }
                      return false
                    }
                    if (known.value.fingerprint === parsed.fingerprint) {
                      capture.current = { status: 'ok' }
                      return true
                    }
                    capture.current = {
                      status: 'mismatch',
                      detail: {
                        host: config.host,
                        port: config.port,
                        algorithm: parsed.algorithm,
                        fingerprint: parsed.fingerprint,
                        previousFingerprint: known.value.fingerprint,
                      },
                    }
                    return false
                  } catch (error) {
                    capture.current = {
                      status: 'error',
                      error: toErrorInfo(error, ERROR_CODE.HOST_KEY_ERROR),
                    }
                    return false
                  }
                }
              : undefined

          const created = this.options.createProvider(config.protocol, {
            config,
            ...(hostVerifier !== undefined ? { hostVerifier } : {}),
          })
          provider = created

          await created.connect(credentials, signal)
          // connect 只保证传输层建立（WebDAV 惰性 client、SFTP 数据通道可能不可用），
          // 这里补一次探活，否则失败要推迟到首次 list。握手成功但数据通道挂死由 ping
          // 自己的 5s 上界兜住；外层取消通过 AbortSignal.any 一并传下去。
          await this.options.requests.run({ timeoutMs: TIMEOUTS.PING }, (pingSignal) =>
            created.ping(AbortSignal.any([signal, pingSignal])),
          )

          // 秘密落盘放在注册之前：注册是成功路径上最后一个可失败步骤，
          // 放在注册之后一旦抛错就会留下已注册却没人使用的会话。
          if (saveSecret && secret && provided !== undefined) {
            await this.options.saveConnectionSecret(config.id, secret)
          }
          if (saveSecret === false && (provided !== undefined || storedTargetMatches)) {
            this.options.deleteConnectionSecret(config.id)
          }

          // 超时或取消可能已经先返回（它只负责 abort，停不下已经发出的 connect）：
          // 到这里再确认一次，否则迟到的那次尝试会把会话注册进表。从这里到 register
          // 之间没有 await，超时回调无法插进来。
          signal.throwIfAborted()

          const sessionId = generateSessionId(created.kind)
          this.options.sessions.register(sessionId, {
            provider: created,
            config,
            protocolType: created.kind,
            isClosing: false,
          })
          // 终端要另开一条连接，凭证只能从主进程取。
          sessionCredentials.set(sessionId, credentials)

          return { sessionId, capabilities: created.capabilities }
        },
      )

      this.sessionOpenedHandler?.()
      logger.info(`Connection established: ${config.name} (${config.id})`)
      return this.success(requestId, tracked.value)
    } catch (error) {
      // 超时或取消时 connect 可能仍在后台完成：先收掉 provider，
      // 迟到的连接会被这次 disconnect 打断，不会留下没人管的活连接。
      if (provider) await provider.disconnect().catch(() => {})

      const captured = capture.current
      if (captured?.status === 'unknown') {
        return this.failure(
          requestId,
          createAppError(
            ERROR_CODE.HOST_KEY_UNKNOWN,
            'Unknown host key',
            captured.detail ? { ...captured.detail } : undefined,
          ),
        )
      }
      if (captured?.status === 'mismatch') {
        return this.failure(
          requestId,
          createAppError(ERROR_CODE.HOST_KEY_MISMATCH, 'Host key mismatch', {
            ...captured.detail,
          }),
        )
      }
      if (captured?.status === 'error') {
        return this.failure(requestId, captured.error)
      }

      const info = toErrorInfo(error, ERROR_CODE.CONN_FAILED)
      logger.warn('Connection failed', {
        connectionId: config.id,
        protocol: config.protocol,
        code: info.code,
        message: info.message,
      })
      return this.failure(requestId, info)
    }
  }

  private async runSessionRequest<T>(
    sessionId: string,
    requestId: string | undefined,
    timeoutMs: number | null,
    fallback: ErrorCode,
    action: string,
    mutation: boolean,
    operation: (provider: FileProvider, signal: AbortSignal) => Promise<T>,
  ): Promise<Result<T>> {
    const id = requestId ?? crypto.randomUUID()
    const startedAt = Date.now()
    const handle = this.getSession(sessionId)
    if (!handle) {
      const error = createErrorInfo(ERROR_CODE.SESSION_NOT_FOUND, `Session not found: ${sessionId}`)
      logger.warn(`Protocol ${action} rejected`, { sessionId, requestId: id, code: error.code })
      return this.failure(id, error)
    }
    if (handle.isClosing) {
      const error = createErrorInfo(ERROR_CODE.SESSION_CLOSING, `Session is closing: ${sessionId}`)
      logger.warn(`Protocol ${action} rejected`, { sessionId, requestId: id, code: error.code })
      return this.failure(id, error)
    }

    try {
      const tracked = await this.options.requests.run({ requestId: id, timeoutMs }, (signal) =>
        operation(handle.provider, signal),
      )
      logger[mutation ? 'info' : 'debug'](`Protocol ${action} succeeded`, {
        sessionId,
        requestId: tracked.requestId,
        durationMs: Date.now() - startedAt,
      })
      return this.success(tracked.requestId, tracked.value)
    } catch (error) {
      const info = toErrorInfo(error, fallback)
      logger.warn(`Protocol ${action} failed`, {
        sessionId,
        requestId: id,
        code: info.code,
        message: info.message,
        durationMs: Date.now() - startedAt,
      })
      return this.failure(id, info)
    }
  }

  async disconnect(sessionId: string, requestId?: string): Promise<Result<void>> {
    return this.closeSession(sessionId, requestId, false)
  }

  /** 心跳判定连接已死时使用：即使还有活跃任务也强制断开并清理会话。 */
  async forceDisconnect(sessionId: string, requestId?: string): Promise<Result<void>> {
    return this.closeSession(sessionId, requestId, true)
  }

  private async closeSession(
    sessionId: string,
    requestId: string | undefined,
    force: boolean,
  ): Promise<Result<void>> {
    const id = requestId ?? crypto.randomUUID()
    const handle = this.getSession(sessionId)
    if (!handle) {
      return this.failure(
        id,
        createErrorInfo(ERROR_CODE.SESSION_NOT_FOUND, `Session not found: ${sessionId}`),
      )
    }
    if (!force && this.hasActiveTasksFn(sessionId)) {
      return this.failure(
        id,
        createErrorInfo(ERROR_CODE.UPLOAD_IN_PROGRESS, 'Transfer in progress'),
      )
    }

    try {
      await this.options.requests.run({ requestId: id, timeoutMs: TIMEOUTS.DISCONNECT }, () =>
        handle.provider.disconnect(),
      )
      logger.info(`Disconnected: ${sessionId}`)
      return this.success(id, undefined)
    } catch (error) {
      return this.failure(id, toErrorInfo(error, ERROR_CODE.DISCONNECT_ERROR))
    } finally {
      this.options.sessions.unregister(sessionId)
      sessionCredentials.delete(sessionId)
      // 会话没了，名下传输任务既跑不动也重试不了。
      this.sessionClosedHandler(sessionId)
    }
  }

  cancel(requestId: string): void {
    this.options.requests.cancel(requestId)
  }

  /** 列出账号可见的 S3 桶，供连接对话框代替手输；此时尚无会话，直接走 SDK 客户端。 */
  async listBuckets(request: ListBucketsRequest): Promise<Result<string[]>> {
    // id 只用于日志与已知主机检索，草稿连接给一个占位值即可。
    const config = this.toConnectionConfig(request.connection, request.connectionId)
    const storedConfig = request.connectionId
      ? this.options.getConnection(request.connectionId)
      : undefined
    const storedTargetMatches = sameCredentialTarget(storedConfig, config)
    const provided =
      request.secret !== undefined && request.secret.length > 0 ? request.secret : undefined
    let secret = provided
    if (secret === undefined && request.connectionId && storedTargetMatches) {
      const stored = await this.options.getConnectionSecret(request.connectionId)
      if (stored.success) secret = stored.value
    }
    if (!secret) {
      return err(createErrorInfo(ERROR_CODE.INVALID_CONFIG, 'S3 credentials are required'))
    }

    try {
      const credentials = this.buildCredentials(config, secret)
      return ok(await listS3Buckets(config, credentials, AbortSignal.timeout(TIMEOUTS.LIST)))
    } catch (error) {
      logger.catch(error, { action: 'list-buckets' })
      return err(toErrorInfo(error, ERROR_CODE.LIST_ERROR))
    }
  }

  private toConnectionConfig(
    connection: Omit<ConnectionConfig, 'id' | 'secretRef' | 'askPasswordOnConnect'>,
    connectionId: string | undefined,
  ): ConnectionConfig {
    return { ...connection, id: connectionId ?? 'draft' }
  }

  async list(
    sessionId: string,
    remotePath: string,
    requestId?: string,
    limit: number = MAX_LIST_ENTRIES,
  ): Promise<Result<FileInfo[]>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      TIMEOUTS.LIST,
      ERROR_CODE.LIST_ERROR,
      'list',
      false,
      async (provider, signal) => {
        const path = sanitizeRemotePath(remotePath)
        const entries: FileInfo[] = []

        for await (const entry of provider.list(path, { signal })) {
          if (entries.length >= limit) {
            logger.warn('Directory listing truncated', { sessionId, path, limit })
            break
          }
          entries.push(toFileInfo(entry))
        }

        return entries
      },
    )
  }

  /** 地址栏提交前确认路径存在且是目录；S3 由 provider 按前缀判定，不存在返回 `NOT_FOUND`。 */
  async stat(sessionId: string, remotePath: string, requestId?: string): Promise<Result<FileInfo>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      TIMEOUTS.LIST,
      ERROR_CODE.LIST_ERROR,
      'stat',
      false,
      async (provider, signal) =>
        toFileInfo(await provider.stat(sanitizeRemotePath(remotePath), signal)),
    )
  }

  async mkdir(sessionId: string, remotePath: string, requestId?: string): Promise<Result<void>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      TIMEOUTS.MKDIR,
      ERROR_CODE.MKDIR_ERROR,
      'mkdir',
      true,
      async (provider, signal) => {
        await provider.mkdir(sanitizeRemotePath(remotePath), { recursive: true, signal })
      },
    )
  }

  async rename(
    sessionId: string,
    file: FileInfo,
    newName: string,
    requestId?: string,
  ): Promise<Result<void>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      TIMEOUTS.RENAME,
      ERROR_CODE.RENAME_ERROR,
      'rename',
      true,
      async (provider, signal) => {
        const from = sanitizeRemotePath(file.absolutePath)
        const to = sanitizeRemotePath(joinPaths(getParentPath(from), newName))
        await provider.rename(from, to, signal)
      },
    )
  }

  /** 修改权限位：`mode` 是渲染层给的全量值，provider 只 chmod 一次，不递归。 */
  async chmod(
    sessionId: string,
    file: FileInfo,
    mode: number,
    requestId?: string,
  ): Promise<Result<void>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      TIMEOUTS.CHMOD,
      ERROR_CODE.CHMOD_ERROR,
      'chmod',
      true,
      async (provider, signal) => {
        if (!provider.chmod) {
          throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'Provider does not support chmod')
        }
        await provider.chmod(sanitizeRemotePath(file.absolutePath), mode, signal)
      },
    )
  }

  async shareLink(
    sessionId: string,
    file: FileInfo,
    expiresInSeconds: number,
  ): Promise<Result<string>> {
    return this.runSessionRequest(
      sessionId,
      undefined,
      TIMEOUTS.PRESIGN,
      ERROR_CODE.NOT_SUPPORTED,
      'share-link',
      false,
      async (provider) => {
        if (!provider.presign) {
          throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'Provider does not support share link')
        }
        return provider.presign(sanitizeRemotePath(file.absolutePath), { expiresInSeconds })
      },
    )
  }

  async delete(
    sessionId: string,
    files: FileInfo[],
    requestId?: string,
  ): Promise<Result<BatchOperationFailure[]>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      TIMEOUTS.DELETE,
      ERROR_CODE.DELETE_ERROR,
      'delete',
      true,
      (provider, signal) =>
        runBatchItems(
          files,
          signal,
          ERROR_CODE.DELETE_ERROR,
          (file) => file.absolutePath,
          (file) => provider.remove(sanitizeRemotePath(file.absolutePath), signal),
        ),
    )
  }

  /** 仅 SFTP 目录：显式走服务端 `rm -rf`；命令不可用时返回 `NOT_SUPPORTED`。 */
  async deleteFast(sessionId: string, file: FileInfo, requestId?: string): Promise<Result<void>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      TIMEOUTS.DELETE,
      ERROR_CODE.DELETE_ERROR,
      'delete-fast',
      true,
      async (provider, signal) => {
        if (!provider.removeFast) {
          throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'Provider does not support fast delete')
        }
        await provider.removeFast(sanitizeRemotePath(file.absolutePath), signal)
      },
    )
  }

  async copy(
    sessionId: string,
    items: CopyMoveItem[],
    requestId?: string,
  ): Promise<Result<BatchOperationFailure[]>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      null,
      ERROR_CODE.COPY_ERROR,
      'copy',
      true,
      (provider, signal) =>
        runBatchItems(
          items,
          signal,
          ERROR_CODE.COPY_ERROR,
          (item) => item.file.absolutePath,
          (item) =>
            copyRemoteEntry(
              provider,
              {
                path: sanitizeRemotePath(item.file.absolutePath),
                kind: item.file.type === FILE_TYPE.DIRECTORY ? 'directory' : 'file',
              },
              sanitizeRemotePath(item.targetPath),
              { signal, overwrite: true },
            ),
        ),
    )
  }

  /** 仅 SFTP：显式走服务端 `cp -a`；命令不可用时返回 `NOT_SUPPORTED`。 */
  async copyFast(
    sessionId: string,
    items: CopyMoveItem[],
    requestId?: string,
  ): Promise<Result<BatchOperationFailure[]>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      null,
      ERROR_CODE.COPY_ERROR,
      'copy-fast',
      true,
      (provider, signal) => {
        const copyFast = provider.copyFast?.bind(provider)
        if (!copyFast) {
          throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'Provider does not support fast copy')
        }
        return runBatchItems(
          items,
          signal,
          ERROR_CODE.COPY_ERROR,
          (item) => item.file.absolutePath,
          (item) =>
            copyFast(
              sanitizeRemotePath(item.file.absolutePath),
              sanitizeRemotePath(item.targetPath),
              item.file.type === FILE_TYPE.DIRECTORY ? 'directory' : 'file',
              signal,
            ),
        )
      },
    )
  }

  async move(
    sessionId: string,
    items: CopyMoveItem[],
    requestId?: string,
  ): Promise<Result<BatchOperationFailure[]>> {
    return this.runSessionRequest(
      sessionId,
      requestId,
      null,
      ERROR_CODE.MOVE_ERROR,
      'move',
      true,
      (provider, signal) =>
        runBatchItems(
          items,
          signal,
          ERROR_CODE.MOVE_ERROR,
          (item) => item.file.absolutePath,
          (item) =>
            provider.rename(
              sanitizeRemotePath(item.file.absolutePath),
              sanitizeRemotePath(item.targetPath),
              signal,
            ),
        ),
    )
  }

  /** SFTP 专用：系统信息需要 SSH 命令通道，其余协议没有可展示的数据。 */
  async systemInfo(sessionId: string): Promise<Result<SystemInfo>> {
    return this.runSessionRequest(
      sessionId,
      undefined,
      TIMEOUTS.SYSTEM_INFO,
      ERROR_CODE.PING_ERROR,
      'system-info',
      false,
      async (provider, signal) => {
        if (!provider.systemInfo) {
          throw new ProviderError(ERROR_CODE.NOT_SUPPORTED, 'Provider does not support system info')
        }
        return provider.systemInfo(signal)
      },
    )
  }

  async ping(sessionId: string, signal?: AbortSignal): Promise<Result<void, ErrorInfo>> {
    const handle = this.getSession(sessionId)
    if (!handle) {
      return err(createErrorInfo(ERROR_CODE.SESSION_NOT_FOUND, `Session not found: ${sessionId}`))
    }

    try {
      await handle.provider.ping(signal)
      return ok(undefined)
    } catch (error) {
      const info = toErrorInfo(error, ERROR_CODE.PING_ERROR)
      logger.warn('Protocol ping failed', {
        sessionId,
        code: info.code,
        message: info.message,
      })
      return err(info)
    }
  }

  async calculateFolderStats(sessionId: string, path: string): Promise<Result<void, ErrorInfo>> {
    const handle = this.getSession(sessionId)
    if (!handle) {
      return err(createErrorInfo(ERROR_CODE.SESSION_NOT_FOUND, `Session not found: ${sessionId}`))
    }

    const root = sanitizeRemotePath(path)
    const tag = `stats:${sessionId}`
    this.options.requests.cancelByTag(tag)

    let operation: Promise<unknown> | undefined
    let lastSentAt = 0
    let pendingProgress: FolderStatsProgress | null = null
    let flushTimer: NodeJS.Timeout | null = null
    const clearFlushTimer = (): void => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer)
        flushTimer = null
      }
    }
    const sendProgress = (progress: FolderStatsProgress): void => {
      lastSentAt = Date.now()
      this.send(EVENT_CHANNEL.FOLDER_STATS_PROGRESS, { sessionId, ...progress })
    }
    const onProgress = (progress: FolderStatsProgress): void => {
      if (progress.isComplete || progress.isCancelled) {
        clearFlushTimer()
        pendingProgress = null
        sendProgress(progress)
        return
      }
      const elapsed = Date.now() - lastSentAt
      if (elapsed >= FOLDER_STATS_PROGRESS_THROTTLE_MS) {
        clearFlushTimer()
        pendingProgress = null
        sendProgress(progress)
        return
      }
      pendingProgress = progress
      flushTimer ??= setTimeout(() => {
        flushTimer = null
        const next = pendingProgress
        pendingProgress = null
        if (next !== null) sendProgress(next)
      }, FOLDER_STATS_PROGRESS_THROTTLE_MS - elapsed)
    }
    try {
      await this.options.requests.run({ timeoutMs: null, tag }, (signal) => {
        operation = collectFolderStats(handle.provider, root, {
          signal,
          onProgress,
        })
        return operation
      })
      return ok(undefined)
    } catch (error) {
      if (isAbortError(error)) {
        // 取消时等 helper 把 isCancelled 终态事件发完，再返回成功。
        await operation?.catch(() => {})
        return ok(undefined)
      }
      return err(toErrorInfo(error, ERROR_CODE.LIST_ERROR))
    } finally {
      clearFlushTimer()
      pendingProgress = null
    }
  }

  cancelCalculateFolderStats(sessionId: string): void {
    this.options.requests.cancelByTag(`stats:${sessionId}`)
  }
}

function toErrorInfo(error: unknown, fallback: ErrorCode): ErrorInfo {
  return toAppError(error, fallback)
}

export const protocolService = new ProtocolService({
  sessions: providerSessionRegistry,
  requests: requestRegistry,
  createProvider,
  getConnection,
  getConnectionSecret,
  saveConnectionSecret,
  deleteConnectionSecret,
})
