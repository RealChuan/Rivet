import type { TFunction } from 'i18next'
import { isErrorCode, type ErrorCode } from '@shared/domain/error.js'
import { ApiError } from '../api/result.js'

type ErrorSelector = (t: TFunction) => string

/**
 * 错误码 → 本地化文案的唯一真源。`Record<ErrorCode, ...>` 保证新增错误码时编译期强制补齐，
 * 不再维护平行的 key 表。
 */
const ERROR_SELECTORS: Record<ErrorCode, ErrorSelector> = {
  AGENT_NO_IDENTITY: (t) => t(($) => $.errors.AGENT_NO_IDENTITY),
  AGENT_NOT_AVAILABLE: (t) => t(($) => $.errors.AGENT_NOT_AVAILABLE),
  ALREADY_EXISTS: (t) => t(($) => $.errors.ALREADY_EXISTS),
  AUTH_ERROR: (t) => t(($) => $.errors.AUTH_ERROR),
  CHMOD_ABORTED: (t) => t(($) => $.errors.CHMOD_ABORTED),
  CHMOD_ERROR: (t) => t(($) => $.errors.CHMOD_ERROR),
  CHMOD_TIMEOUT: (t) => t(($) => $.errors.CHMOD_TIMEOUT),
  CLEANUP_ERROR: (t) => t(($) => $.errors.CLEANUP_ERROR),
  CONFIG_ERROR: (t) => t(($) => $.errors.CONFIG_ERROR),
  CONN_FAILED: (t) => t(($) => $.errors.CONN_FAILED),
  CONN_NOT_FOUND: (t) => t(($) => $.errors.CONN_NOT_FOUND),
  COPY_ABORTED: (t) => t(($) => $.errors.COPY_ABORTED),
  COPY_ERROR: (t) => t(($) => $.errors.COPY_ERROR),
  DECRYPT_FORMAT_ERROR: (t) => t(($) => $.errors.DECRYPT_FORMAT_ERROR),
  DECRYPT_UNAVAILABLE: (t) => t(($) => $.errors.DECRYPT_UNAVAILABLE),
  DECRYPTION_ERROR: (t) => t(($) => $.errors.DECRYPTION_ERROR),
  DELETE_ABORTED: (t) => t(($) => $.errors.DELETE_ABORTED),
  DELETE_ERROR: (t) => t(($) => $.errors.DELETE_ERROR),
  DELETE_TIMEOUT: (t) => t(($) => $.errors.DELETE_TIMEOUT),
  DIALOG_ERROR: (t) => t(($) => $.errors.DIALOG_ERROR),
  DISCONNECT_ERROR: (t) => t(($) => $.errors.DISCONNECT_ERROR),
  DOWNLOAD_ABORTED: (t) => t(($) => $.errors.DOWNLOAD_ABORTED),
  DOWNLOAD_ERROR: (t) => t(($) => $.errors.DOWNLOAD_ERROR),
  ENCRYPTION_ERROR: (t) => t(($) => $.errors.ENCRYPTION_ERROR),
  ENCRYPT_UNAVAILABLE: (t) => t(($) => $.errors.ENCRYPT_UNAVAILABLE),
  HOST_KEY_ERROR: (t) => t(($) => $.errors.HOST_KEY_ERROR),
  HOST_KEY_MISMATCH: (t) => t(($) => $.errors.HOST_KEY_MISMATCH),
  HOST_KEY_UNKNOWN: (t) => t(($) => $.errors.HOST_KEY_UNKNOWN),
  IMAGE_CACHE_MISS: (t) => t(($) => $.errors.IMAGE_CACHE_MISS),
  IMAGE_LOAD_FAILED: (t) => t(($) => $.errors.IMAGE_LOAD_FAILED),
  INVALID_CONFIG: (t) => t(($) => $.errors.INVALID_CONFIG),
  INVALID_STATE: (t) => t(($) => $.errors.INVALID_STATE),
  KEY_FILE_UNREADABLE: (t) => t(($) => $.errors.KEY_FILE_UNREADABLE),
  KEY_PARSE_FAILED: (t) => t(($) => $.errors.KEY_PARSE_FAILED),
  LIST_ABORTED: (t) => t(($) => $.errors.LIST_ABORTED),
  LIST_ERROR: (t) => t(($) => $.errors.LIST_ERROR),
  LIST_FAILED: (t) => t(($) => $.errors.LIST_FAILED),
  LIST_TIMEOUT: (t) => t(($) => $.errors.LIST_TIMEOUT),
  MKDIR_ABORTED: (t) => t(($) => $.errors.MKDIR_ABORTED),
  MKDIR_ERROR: (t) => t(($) => $.errors.MKDIR_ERROR),
  MKDIR_TIMEOUT: (t) => t(($) => $.errors.MKDIR_TIMEOUT),
  MOVE_ABORTED: (t) => t(($) => $.errors.MOVE_ABORTED),
  MOVE_ERROR: (t) => t(($) => $.errors.MOVE_ERROR),
  NOT_FOUND: (t) => t(($) => $.errors.NOT_FOUND),
  NOT_SUPPORTED: (t) => t(($) => $.errors.NOT_SUPPORTED),
  PASSPHRASE_REQUIRED: (t) => t(($) => $.errors.PASSPHRASE_REQUIRED),
  PATH_ERROR: (t) => t(($) => $.errors.PATH_ERROR),
  PATH_TRAVERSAL: (t) => t(($) => $.errors.PATH_TRAVERSAL),
  PERMISSION_DENIED: (t) => t(($) => $.errors.PERMISSION_DENIED),
  PING_ERROR: (t) => t(($) => $.errors.PING_ERROR),
  PLAYER_LAUNCH_FAILED: (t) => t(($) => $.errors.PLAYER_LAUNCH_FAILED),
  PLAYER_NOT_CONFIGURED: (t) => t(($) => $.errors.PLAYER_NOT_CONFIGURED),
  PLAYER_PROTOCOL_UNSUPPORTED: (t) => t(($) => $.errors.PLAYER_PROTOCOL_UNSUPPORTED),
  RENAME_ABORTED: (t) => t(($) => $.errors.RENAME_ABORTED),
  RENAME_ERROR: (t) => t(($) => $.errors.RENAME_ERROR),
  RENAME_TIMEOUT: (t) => t(($) => $.errors.RENAME_TIMEOUT),
  REQUEST_ABORTED: (t) => t(($) => $.errors.REQUEST_ABORTED),
  REQUEST_TIMEOUT: (t) => t(($) => $.errors.REQUEST_TIMEOUT),
  SAVE_ERROR: (t) => t(($) => $.errors.SAVE_ERROR),
  SELF_CONTAINED: (t) => t(($) => $.errors.SELF_CONTAINED),
  SESSION_CLOSING: (t) => t(($) => $.errors.SESSION_CLOSING),
  SESSION_NOT_FOUND: (t) => t(($) => $.errors.SESSION_NOT_FOUND),
  TERMINAL_NOT_FOUND: (t) => t(($) => $.errors.TERMINAL_NOT_FOUND),
  TERMINAL_NOT_SUPPORTED: (t) => t(($) => $.errors.TERMINAL_NOT_SUPPORTED),
  TERMINAL_OPEN_FAILED: (t) => t(($) => $.errors.TERMINAL_OPEN_FAILED),
  TERMINAL_UNAVAILABLE: (t) => t(($) => $.errors.TERMINAL_UNAVAILABLE),
  UPLOAD_ABORTED: (t) => t(($) => $.errors.UPLOAD_ABORTED),
  UPLOAD_ERROR: (t) => t(($) => $.errors.UPLOAD_ERROR),
  UPLOAD_IN_PROGRESS: (t) => t(($) => $.errors.UPLOAD_IN_PROGRESS),
}

const UNKNOWN_SELECTOR: ErrorSelector = (t) => t(($) => $.errors.UNKNOWN)

export function errorMessageKey(code: ErrorCode): string {
  return code in ERROR_SELECTORS ? `errors.${code}` : 'errors.UNKNOWN'
}

export function resolveErrorCodeMessage(t: TFunction, code: ErrorCode): string {
  return (ERROR_SELECTORS[code] ?? UNKNOWN_SELECTOR)(t)
}

function readServerMessage(detail: unknown): string | undefined {
  if (typeof detail !== 'object' || detail === null) return undefined
  const value = (detail as Record<string, unknown>).serverMessage
  if (typeof value !== 'string') return undefined

  const cleaned = value.replace(/\s+/g, ' ').trim()
  return cleaned.length > 0 ? cleaned : undefined
}

function serverMessageOf(error: unknown): string | undefined {
  if (error instanceof ApiError) return readServerMessage(error.appError.detail)
  if (typeof error === 'object' && error !== null && 'detail' in error) {
    return readServerMessage(error.detail)
  }
  return undefined
}

function errorCodeOf(error: unknown): ErrorCode | undefined {
  if (error instanceof ApiError) return error.code
  if (typeof error === 'object' && error !== null && 'code' in error && isErrorCode(error.code)) {
    return error.code
  }
  return undefined
}

export function resolveErrorMessage(t: TFunction, error: unknown): string {
  const code = errorCodeOf(error)
  if (code === undefined) return UNKNOWN_SELECTOR(t)

  const base = resolveErrorCodeMessage(t, code)
  const serverMessage = serverMessageOf(error)
  return serverMessage ? `${base}: ${serverMessage}` : base
}
