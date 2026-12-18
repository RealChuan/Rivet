import { describe, expect, it } from 'vitest'
import { ERROR_CODE } from '@shared/constants/index.js'
import { ProviderError } from '../errors.js'
import { toS3ProviderError } from './error-map.js'

describe('S3 error map 边界', () => {
  it('Code 优先于 name，HTTP 状态码在无已知名字时兜底', () => {
    const byStatus = Object.assign(new Error('forbidden'), {
      name: 'UnknownError',
      $metadata: { httpStatusCode: 403 },
    })
    expect(toS3ProviderError(byStatus, 'list').code).toBe(ERROR_CODE.PERMISSION_DENIED)

    const byCode = Object.assign(new Error('missing'), {
      name: 'UnknownError',
      Code: 'NoSuchKey',
      $metadata: { httpStatusCode: 500 },
    })
    expect(toS3ProviderError(byCode, 'stat').code).toBe(ERROR_CODE.NOT_FOUND)
  })

  it('状态码兜底覆盖 400/401/412，其余退回 CONN_FAILED', () => {
    const mapStatus = (httpStatusCode: number) =>
      toS3ProviderError(Object.assign(new Error('x'), { $metadata: { httpStatusCode } }), 'list')
        .code

    expect(mapStatus(400)).toBe(ERROR_CODE.INVALID_CONFIG)
    expect(mapStatus(401)).toBe(ERROR_CODE.AUTH_ERROR)
    expect(mapStatus(412)).toBe(ERROR_CODE.ALREADY_EXISTS)
    expect(mapStatus(503)).toBe(ERROR_CODE.CONN_FAILED)
  })

  it('serverMessage 由 Code/name 与 message 拼接，缺失字段不产生多余冒号', () => {
    const withCodeOnly = Object.assign(new Error(''), { Code: 'AccessDenied' })
    const mapped = toS3ProviderError(withCodeOnly, 'delete')
    expect(mapped.code).toBe(ERROR_CODE.PERMISSION_DENIED)
    expect(mapped.detail).toEqual({ serverMessage: 'AccessDenied' })

    const withoutParts = toS3ProviderError({}, 'delete')
    expect(withoutParts.code).toBe(ERROR_CODE.CONN_FAILED)
    expect(withoutParts.detail).toBeUndefined()
  })

  it('ProviderError 与 AbortError 不被二次包装', () => {
    const original = new ProviderError(ERROR_CODE.NOT_FOUND, 'missing')
    expect(toS3ProviderError(original, 'stat')).toBe(original)

    const abort = new Error('aborted')
    abort.name = 'AbortError'
    expect(toS3ProviderError(abort, 'upload').code).toBe(ERROR_CODE.REQUEST_ABORTED)
  })
})
