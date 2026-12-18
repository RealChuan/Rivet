import { describe, expect, it } from 'vitest'
import { ERROR_CODE } from '@shared/constants/index.js'
import { ProviderError } from '../errors.js'
import { toProviderError } from './error-map.js'

describe('SMB error map', () => {
  it('映射已知 NTSTATUS / Node errno', () => {
    expect(
      toProviderError(
        Object.assign(new Error('denied'), { code: 'STATUS_ACCESS_DENIED' }),
        ERROR_CODE.LIST_ERROR,
      ).code,
    ).toBe(ERROR_CODE.PERMISSION_DENIED)
    expect(
      toProviderError(
        Object.assign(new Error('collision'), { code: 'STATUS_OBJECT_NAME_COLLISION' }),
        ERROR_CODE.COPY_ERROR,
      ).code,
    ).toBe(ERROR_CODE.ALREADY_EXISTS)
    expect(
      toProviderError(
        Object.assign(new Error('missing'), { code: 'ENOENT' }),
        ERROR_CODE.LIST_ERROR,
      ).code,
    ).toBe(ERROR_CODE.NOT_FOUND)
    expect(
      toProviderError(
        Object.assign(new Error('timeout'), { code: 'STATUS_IO_TIMEOUT' }),
        ERROR_CODE.LIST_ERROR,
      ).code,
    ).toBe(ERROR_CODE.REQUEST_TIMEOUT)
  })

  it('未知状态码退回 fallback 并保留 detail.status', () => {
    const mapped = toProviderError(
      Object.assign(new Error('weird'), { code: 'STATUS_SOMETHING_NEW' }),
      ERROR_CODE.DELETE_ERROR,
    )

    expect(mapped.code).toBe(ERROR_CODE.DELETE_ERROR)
    expect(mapped.detail).toEqual({ status: 'STATUS_SOMETHING_NEW' })
    expect(mapped.message).toBe('weird')
  })

  it('非 Error 值也收敛为 ProviderError', () => {
    const mapped = toProviderError('plain failure', ERROR_CODE.CONN_FAILED)

    expect(mapped).toBeInstanceOf(ProviderError)
    expect(mapped.code).toBe(ERROR_CODE.CONN_FAILED)
    expect(mapped.message).toBe('plain failure')
    expect(mapped.detail).toBeUndefined()
  })

  it('已有 ProviderError 原样返回', () => {
    const original = new ProviderError(ERROR_CODE.NOT_FOUND, 'gone')
    expect(toProviderError(original, ERROR_CODE.LIST_ERROR)).toBe(original)
  })
})
