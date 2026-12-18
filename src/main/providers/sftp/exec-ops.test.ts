import { describe, expect, it, vi } from 'vitest'
import { ERROR_CODE } from '@shared/constants/index.js'
import type { SftpConnection } from './connection-types.js'
import { ProviderError } from '../errors.js'
import { createExecOps, type ExecFailure } from './exec-ops.js'

function makeConnection(exec: SftpConnection['exec']): SftpConnection {
  const notUsed = (): never => {
    throw new Error('not used in exec-ops test')
  }
  return {
    connect: notUsed,
    disconnect: notUsed,
    ping: notUsed,
    list: notUsed,
    stat: notUsed,
    lstat: notUsed,
    mkdir: notUsed,
    rmdir: notUsed,
    unlink: notUsed,
    rename: notUsed,
    chmod: notUsed,
    statvfs: notUsed,
    exec,
    sshVersion: notUsed,
    openRead: notUsed,
    openWrite: notUsed,
  }
}

const failure: ExecFailure = { errorCode: ERROR_CODE.DELETE_ERROR, message: 'delete failed' }

describe('createExecOps', () => {
  it('探测结果按二进制名缓存，未命中标记视为不可用', async () => {
    const exec = vi.fn((command: string) =>
      Promise.resolve(command.includes('rm') ? 'rivet-exec-ok' : ''),
    )
    const ops = createExecOps(makeConnection(exec))

    await expect(ops.probe('rm', failure)).resolves.toBe(true)
    await expect(ops.probe('rm', failure)).resolves.toBe(true)
    await expect(ops.probe('cp', failure)).resolves.toBe(false)
    expect(exec).toHaveBeenCalledTimes(2)

    ops.reset()
    await ops.probe('rm', failure)
    expect(exec).toHaveBeenCalledTimes(3)
  })

  it('探测传输层失败不缓存，并把错误包装为指定错误码', async () => {
    const exec = vi
      .fn<SftpConnection['exec']>()
      .mockRejectedValueOnce(new Error('channel closed'))
      .mockResolvedValueOnce('rivet-exec-ok')
    const ops = createExecOps(makeConnection(exec))

    await expect(ops.probe('rm', failure)).rejects.toMatchObject({
      code: ERROR_CODE.DELETE_ERROR,
      detail: { serverMessage: 'channel closed' },
    })
    await expect(ops.probe('rm', failure)).resolves.toBe(true)
    expect(exec).toHaveBeenCalledTimes(2)
  })

  it('取消错误原样抛出，不包装成业务失败', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    const connection = makeConnection(vi.fn().mockRejectedValue(abort))
    const ops = createExecOps(connection)
    const controller = new AbortController()
    controller.abort()

    await expect(ops.probe('rm', failure, controller.signal)).rejects.toBe(abort)
    await expect(ops.run('rm -rf x', 'marker', failure, controller.signal)).rejects.toBe(abort)
  })

  it('run 缺少标记时附带截断后的输出，成功时返回原始输出', async () => {
    const longOutput = `  ${'e'.repeat(5000)}  `
    const exec = vi
      .fn<SftpConnection['exec']>()
      .mockResolvedValueOnce(longOutput)
      .mockResolvedValueOnce('ok rivet-copy-ok')
      .mockResolvedValueOnce('  \n')
    const ops = createExecOps(makeConnection(exec))

    const truncatedError = await ops
      .run('cp', 'rivet-copy-ok', failure)
      .catch((error: unknown) => error)
    expect(truncatedError).toBeInstanceOf(ProviderError)
    expect(truncatedError).toMatchObject({
      code: ERROR_CODE.DELETE_ERROR,
      detail: { serverMessage: 'e'.repeat(4096) },
    })

    await expect(ops.run('cp', 'rivet-copy-ok', failure)).resolves.toBe('ok rivet-copy-ok')

    const emptyError = await ops.run('cp', 'marker', failure).catch((error: unknown) => error)
    expect(emptyError).toBeInstanceOf(ProviderError)
    expect(emptyError).toMatchObject({ code: ERROR_CODE.DELETE_ERROR })
  })
})
