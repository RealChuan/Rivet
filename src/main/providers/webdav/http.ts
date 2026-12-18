import crypto from 'node:crypto'
import { Readable } from 'node:stream'
import { Agent, request as undiciRequest, type Dispatcher } from 'undici'
import type { ErrorCode } from '@shared/domain/error.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { formatErrorMessage } from '@shared/utils/index.js'
import { logger } from '../../utils/logger.js'
import { ProviderError } from '../errors.js'
import {
  buildBasicAuthorization,
  buildDigestAuthorization,
  parseDigestChallenge,
  type DigestChallenge,
} from './auth.js'
import { HTTP_STATUS, isHttpSuccess } from './http-status.js'

export interface WebdavHttpOptions {
  baseUrl: string
  username: string
  password: string
  rejectUnauthorized: boolean
}

export interface WebdavHttpRequestOptions {
  headers?: Record<string, string>
  body?: Readable | Uint8Array | string
  signal?: AbortSignal
}

export const MAX_XML_RESPONSE_BYTES = 16 * 1024 * 1024
export const MAX_ERROR_BODY_BYTES = 16 * 1024
export const MAX_SERVER_MESSAGE_LENGTH = 512

export interface WebdavHttpResponse {
  status: number
  headers: Record<string, string>
  body: ReadableStream<Uint8Array>
  /** 读取响应正文；超过 `maxBytes` 时按 `truncate` 决定截断还是抛错。 */
  text: (maxBytes?: number, options?: { truncate?: boolean }) => Promise<string>
}

export interface WebdavHttpPort {
  request(
    method: string,
    path: string,
    opts?: WebdavHttpRequestOptions,
  ): Promise<WebdavHttpResponse>
  close(): Promise<void>
}

export type DispatcherFactory = (options: {
  connect: { rejectUnauthorized: boolean }
  allowH2?: boolean
}) => Dispatcher

interface WebdavHttpDeps {
  request?: typeof undiciRequest
  createDispatcher?: DispatcherFactory
  random?: () => string
}

export function createDispatcher(
  rejectUnauthorized: boolean,
  factory: DispatcherFactory = (options) => new Agent(options),
): Dispatcher {
  // undici@8 默认允许 ALPN 协商 h2；HTTP/2 在上传请求被 abort 时可能留下孤儿流，
  // 会话空转 DATA 帧导致原生内存耗尽（https://github.com/nodejs/undici/issues/6187）。
  // WebDAV 强制 HTTP/1.1 避开这条路径。
  return factory({ connect: { rejectUnauthorized }, allowH2: false })
}

/** 路径逐段编码；`%` 也会被编码，避免把文件名里的半截转义当成已编码序列。 */
export function encodePath(path: string): string {
  return path
    .split('/')
    .map((segment) => {
      try {
        return encodeURIComponent(segment)
      } catch {
        throw new ProviderError(
          ERROR_CODE.PATH_ERROR,
          'WebDAV path contains characters that cannot be URL-encoded',
        )
      }
    })
    .join('/')
}

/** 请求行里的 request-target；Digest 的 uri 必须与它逐字节一致。 */
function requestTarget(path: string): string {
  const prefix = path.startsWith('/') ? '' : '/'
  return `${prefix}${encodePath(path)}`
}

function joinUrl(baseUrl: string, path: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl
  return `${base}${requestTarget(path)}`
}

/** 非 2xx 响应必须排空，否则连接无法复用，流式上传还会一直往内存里缓冲。 */
async function discard(response: WebdavHttpResponse): Promise<void> {
  await response.body.cancel().catch(() => {})
}

export async function readLimitedResponseText(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const chunks: string[] = []
  let total = 0
  let truncated = false

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.byteLength === 0) continue
      if (total + value.byteLength > maxBytes) {
        const remaining = maxBytes - total
        if (remaining > 0) {
          chunks.push(decoder.decode(value.subarray(0, remaining), { stream: true }))
        }
        truncated = true
        break
      }
      total += value.byteLength
      chunks.push(decoder.decode(value, { stream: true }))
    }
    chunks.push(decoder.decode())
  } finally {
    if (truncated) await reader.cancel().catch(() => {})
    reader.releaseLock()
  }

  return { text: chunks.join(''), truncated }
}

/** 读取错误正文并清洗：去掉 HTML 标签与控制字符，再按长度截断；不把整段响应写进日志。 */
async function readServerMessage(response: WebdavHttpResponse): Promise<string | undefined> {
  let raw: string
  try {
    raw = await response.text(MAX_ERROR_BODY_BYTES, { truncate: true })
  } catch {
    // 错误正文不可读时仍按状态码报错。
    return undefined
  } finally {
    await response.body.cancel().catch(() => {})
  }

  const cleaned = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length === 0) return undefined
  return cleaned.length > MAX_SERVER_MESSAGE_LENGTH
    ? `${cleaned.slice(0, MAX_SERVER_MESSAGE_LENGTH)}…`
    : cleaned
}

function statusError(status: number, serverMessage?: string): ProviderError {
  const code: ErrorCode =
    status === HTTP_STATUS.UNAUTHORIZED
      ? ERROR_CODE.AUTH_ERROR
      : status === HTTP_STATUS.FORBIDDEN
        ? ERROR_CODE.PERMISSION_DENIED
        : status === HTTP_STATUS.NOT_FOUND
          ? ERROR_CODE.NOT_FOUND
          : status === HTTP_STATUS.METHOD_NOT_ALLOWED
            ? ERROR_CODE.NOT_SUPPORTED
            : status === HTTP_STATUS.CONFLICT
              ? ERROR_CODE.ALREADY_EXISTS
              : ERROR_CODE.CONN_FAILED
  const message = `WebDAV request failed with status ${status}${serverMessage ? `: ${serverMessage}` : ''}`
  return new ProviderError(
    code,
    message,
    serverMessage !== undefined ? { serverMessage } : undefined,
  )
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

const MAX_REDIRECTS = 3

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308
}

function resolveRedirect(currentUrl: string, location: string): URL {
  let next: URL
  try {
    next = new URL(location, currentUrl)
  } catch {
    throw new ProviderError(ERROR_CODE.PATH_ERROR, `Invalid redirect location: ${location}`)
  }

  const current = new URL(currentUrl)
  if (next.origin !== current.origin) {
    throw new ProviderError(ERROR_CODE.CONN_FAILED, `Redirect crossed origin: ${location}`)
  }
  return next
}

function normalizeHeaders(
  headers: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue
    result[key] = Array.isArray(value) ? value.join(', ') : value
  }
  return result
}

/**
 * 只做 HTTP：Basic 预置、401 Digest challenge 时缓存并重试一次。
 * 基于 undici 是为了注入 dispatcher 关闭自签证书校验。
 */
export class WebdavHttpClient implements WebdavHttpPort {
  private readonly options: WebdavHttpOptions
  private readonly requestFn: typeof undiciRequest
  private readonly random: () => string
  private readonly dispatcher: Dispatcher
  private digest: DigestChallenge | null = null
  private nonceCount = 0

  constructor(options: WebdavHttpOptions, deps: WebdavHttpDeps = {}) {
    this.options = options
    this.requestFn = deps.request ?? undiciRequest
    this.random = deps.random ?? (() => crypto.randomUUID().replace(/-/g, ''))
    this.dispatcher = createDispatcher(options.rejectUnauthorized, deps.createDispatcher)
  }

  private authorization(method: string, target: string): string {
    if (!this.digest) {
      return buildBasicAuthorization(this.options.username, this.options.password)
    }

    this.nonceCount += 1
    const nc = this.nonceCount.toString(16).padStart(8, '0')
    const cnonce = this.random()

    return buildDigestAuthorization(this.digest, {
      method,
      // Digest 计算必须使用请求行里的编码后路径，否则含空格/非 ASCII 的文件名会被服务端判 401。
      uri: target,
      username: this.options.username,
      password: this.options.password,
      nc,
      cnonce,
    })
  }

  private async send(
    url: string,
    method: string,
    body: WebdavHttpRequestOptions['body'],
    signal: AbortSignal | undefined,
    headers: Record<string, string>,
  ): Promise<WebdavHttpResponse> {
    const controller = new AbortController()
    const onAbort = (): void => controller.abort(signal?.reason)
    signal?.addEventListener('abort', onAbort, { once: true })
    if (signal?.aborted) controller.abort(signal.reason)

    try {
      const response = await this.requestFn(url, {
        method,
        headers,
        ...(body !== undefined ? { body } : {}),
        signal: controller.signal,
        dispatcher: this.dispatcher,
      })

      const webBody = Readable.toWeb(response.body) as ReadableStream<Uint8Array>

      return {
        status: response.statusCode,
        headers: normalizeHeaders(response.headers),
        body: webBody,
        text: async (maxBytes = MAX_XML_RESPONSE_BYTES, options = {}) => {
          const result = await readLimitedResponseText(webBody, maxBytes)
          if (result.truncated && options.truncate !== true) {
            throw new ProviderError(
              ERROR_CODE.CONN_FAILED,
              `WebDAV response body exceeds ${maxBytes} bytes`,
            )
          }
          return result.text
        },
      }
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) {
        throw new ProviderError(ERROR_CODE.REQUEST_ABORTED, 'WebDAV request aborted')
      }
      logger.catch(error, { action: 'webdav-request', method, url })
      throw error instanceof ProviderError
        ? error
        : new ProviderError(ERROR_CODE.CONN_FAILED, formatErrorMessage(error))
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  async request(
    method: string,
    path: string,
    opts: WebdavHttpRequestOptions = {},
  ): Promise<WebdavHttpResponse> {
    let url: string
    try {
      url = joinUrl(this.options.baseUrl, path)
    } catch (error) {
      throw error instanceof ProviderError
        ? error
        : new ProviderError(ERROR_CODE.PATH_ERROR, formatErrorMessage(error))
    }

    let target = requestTarget(path)
    const body = opts.body
    let redirects = 0

    // Apache mod_dir 会把缺少结尾斜杠的集合路径 301 到带斜杠的地址；
    // WebDAV 客户端必须跟随，否则目录 stat/list/delete 都会失败。
    while (true) {
      const headers: Record<string, string> = {
        ...opts.headers,
        authorization: this.authorization(method, target),
      }

      // RFC 4918 的 Destination 是 URI；Apache mod_dav 不接受纯路径，补成绝对 URL。
      if (headers.destination?.startsWith('/')) {
        const base = this.options.baseUrl.replace(/\/+$/, '')
        headers.destination = `${base}${headers.destination}`
      }

      let response = await this.send(url, method, body, opts.signal, headers)

      if (response.status === HTTP_STATUS.UNAUTHORIZED && !this.digest) {
        const challenge = parseDigestChallenge(response.headers['www-authenticate'] ?? '')
        if (challenge && !(body instanceof Readable)) {
          await discard(response)
          this.digest = challenge
          headers.authorization = this.authorization(method, target)
          response = await this.send(url, method, body, opts.signal, headers)
        }
      }

      if (
        isRedirectStatus(response.status) &&
        response.headers.location !== undefined &&
        redirects < MAX_REDIRECTS &&
        !(body instanceof Readable)
      ) {
        await discard(response)
        const next = resolveRedirect(url, response.headers.location)
        url = next.toString()
        target = `${next.pathname}${next.search}`
        redirects += 1
        continue
      }

      if (!isHttpSuccess(response.status)) {
        const serverMessage = await readServerMessage(response)
        logger.warn('WebDAV request failed', {
          method,
          url,
          status: response.status,
          serverMessage,
        })
        throw statusError(response.status, serverMessage)
      }

      return response
    }
  }

  async close(): Promise<void> {
    await this.dispatcher.close()
  }
}
