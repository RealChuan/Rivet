import { describe, expect, it } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { ERROR_CODE } from '@shared/constants/index.js'
import { ApiError } from '../../../api/result.js'
import { batchFailuresOf, toErrorInfo } from './file-operation-outcome.js'

const file = (path: string): FileInfo => ({
  name: path.split('/').pop() ?? path,
  type: 'file',
  size: 1,
  modifyTime: 0,
  absolutePath: path,
  isHidden: false,
})

describe('toErrorInfo', () => {
  it('ApiError 直接返回携带的 AppError', () => {
    const appError = { code: ERROR_CODE.COPY_ERROR, message: 'copy failed' } as const

    expect(toErrorInfo(new ApiError(appError), ERROR_CODE.MOVE_ERROR)).toEqual(appError)
  })

  it('普通 Error 回落到指定错误码', () => {
    expect(toErrorInfo(new Error('boom'), ERROR_CODE.MOVE_ERROR)).toEqual({
      code: ERROR_CODE.MOVE_ERROR,
      message: 'boom',
    })
  })

  it('带合法错误码的对象保留原错误码', () => {
    expect(
      toErrorInfo(
        { code: ERROR_CODE.PERMISSION_DENIED, message: 'denied' },
        ERROR_CODE.DELETE_ERROR,
      ),
    ).toEqual({ code: ERROR_CODE.PERMISSION_DENIED, message: 'denied' })
  })
})

describe('batchFailuresOf', () => {
  it('把同一个错误映射到所有条目的路径', () => {
    const files = [file('/a.txt'), file('/b.txt')]

    expect(batchFailuresOf(files, new Error('offline'), ERROR_CODE.DELETE_ERROR)).toEqual([
      {
        path: '/a.txt',
        error: { code: ERROR_CODE.DELETE_ERROR, message: 'offline' },
      },
      {
        path: '/b.txt',
        error: { code: ERROR_CODE.DELETE_ERROR, message: 'offline' },
      },
    ])
  })
})
