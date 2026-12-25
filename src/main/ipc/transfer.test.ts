/* eslint-disable @typescript-eslint/unbound-method -- vitest expect() 需要分离方法引用 */
import { ipcMain } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TRANSFER_DIRECTION } from '@shared/constants/index.js'
import { transferContract } from '@shared/contract/transfer.contract.js'

vi.mock('../stores/index.js', () => ({
  getTransferSettings: vi.fn(() => ({
    maxUploadConcurrency: 5,
    maxDownloadConcurrency: 5,
    maxUploadFolderConcurrency: 5,
    maxDownloadFolderConcurrency: 5,
    maxUploadBytesPerSecond: 0,
    maxDownloadBytesPerSecond: 0,
  })),
  setTransferSettings: vi.fn(() => ({ success: true, value: undefined, error: null })),
}))

vi.mock('../services/transfer/index.js', () => ({
  transferService: {
    addTasks: vi.fn().mockReturnValue({ added: [], duplicates: [] }),
    cancel: vi.fn(),
    cancelAll: vi.fn(),
    retry: vi.fn(),
    retryAll: vi.fn(),
    getTasks: vi.fn().mockReturnValue([]),
    getConcurrency: vi.fn().mockReturnValue(3),
    setConcurrency: vi.fn(),
    getFolderConcurrency: vi.fn().mockReturnValue(6),
    setFolderConcurrency: vi.fn(),
    checkLocalFiles: vi.fn().mockReturnValue([]),
    getLastDir: vi.fn().mockReturnValue(null),
    setLastDir: vi.fn(),
  },
  getTransferSpeedLimit: vi.fn().mockReturnValue(0),
  setTransferSpeedLimit: vi.fn((_direction: unknown, bytesPerSecond: number) => bytesPerSecond),
}))

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>

const handleMock = (ipcMain as unknown as { handle: { mock: { calls: Array<[string, Handler]> } } })
  .handle

function getHandler(channel: string): Handler {
  const call = handleMock.mock.calls.find(([name]) => name === channel)
  if (!call) throw new Error(`channel not registered: ${channel}`)
  return call[1]
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.clearAllMocks()
})

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: (() => void) | undefined
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve: () => resolve?.() }
}

describe('transfer IPC handlers', () => {
  it('注册契约里的全部通道（含此前遗漏的 4 个）', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    setupTransferIpcHandlers()

    expect(handleMock.mock.calls.map(([channel]) => channel).sort()).toEqual(
      Object.keys(transferContract).sort(),
    )
  })

  it('add 转发任务数组', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    setupTransferIpcHandlers()

    const tasks = [
      {
        id: '1',
        sessionId: 's1',
        direction: 'upload',
        localPath: '/local/a.txt',
        remotePath: '/remote/a.txt',
        itemName: 'a.txt',
        itemType: 'file',
        status: 'waiting',
        fileSize: 1,
        transferredSize: 0,
        createdAt: 1,
      },
    ]
    await getHandler('transfer.add')({}, tasks)

    expect(transferService.addTasks).toHaveBeenCalledWith(tasks)
  })

  it('add 拒绝结构不合法的任务，不转发给服务', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    setupTransferIpcHandlers()

    const result = await getHandler('transfer.add')({}, [{ id: '1' }])

    expect(result).toMatchObject({ success: false, error: { code: 'INVALID_CONFIG' } })
    expect(transferService.addTasks).not.toHaveBeenCalled()
  })

  it('cancel 转发 taskId', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    setupTransferIpcHandlers()

    await getHandler('transfer.cancel')({}, 'task-1')

    expect(transferService.cancel).toHaveBeenCalledWith('task-1')
  })

  it('cancelAll 转发会话与方向', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    setupTransferIpcHandlers()

    await getHandler('transfer.cancelAll')({}, 'session-1', TRANSFER_DIRECTION.DOWNLOAD)

    expect(transferService.cancelAll).toHaveBeenCalledWith('session-1', TRANSFER_DIRECTION.DOWNLOAD)
  })

  it('getTasks 转发 sessionId', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    setupTransferIpcHandlers()

    await getHandler('transfer.getTasks')({}, 'session-1')

    expect(transferService.getTasks).toHaveBeenCalledWith('session-1')
  })

  it('setConcurrency 转发并发数与方向', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    vi.mocked(transferService.getConcurrency).mockReturnValue(3)
    setupTransferIpcHandlers()

    await getHandler('transfer.setConcurrency')({}, 5, TRANSFER_DIRECTION.UPLOAD)

    expect(transferService.setConcurrency).toHaveBeenCalledWith(5, TRANSFER_DIRECTION.UPLOAD)
    const { setTransferSettings } = await import('../stores/index.js')
    expect(setTransferSettings).toHaveBeenCalledWith({
      maxUploadConcurrency: 3,
      maxDownloadConcurrency: 5,
      maxUploadFolderConcurrency: 5,
      maxDownloadFolderConcurrency: 5,
      maxUploadBytesPerSecond: 0,
      maxDownloadBytesPerSecond: 0,
    })
  })

  it('setFolderConcurrency 转发并持久化文件夹并发', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    vi.mocked(transferService.getFolderConcurrency).mockReturnValue(12)
    setupTransferIpcHandlers()

    await getHandler('transfer.setFolderConcurrency')({}, 12, TRANSFER_DIRECTION.UPLOAD)

    expect(transferService.setFolderConcurrency).toHaveBeenCalledWith(12, TRANSFER_DIRECTION.UPLOAD)
    const { setTransferSettings } = await import('../stores/index.js')
    expect(setTransferSettings).toHaveBeenCalledWith({
      maxUploadConcurrency: 5,
      maxDownloadConcurrency: 5,
      maxUploadFolderConcurrency: 12,
      maxDownloadFolderConcurrency: 5,
      maxUploadBytesPerSecond: 0,
      maxDownloadBytesPerSecond: 0,
    })
  })

  it('getFolderConcurrency 返回当前文件夹并发', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    vi.mocked(transferService.getFolderConcurrency).mockReturnValue(6)
    setupTransferIpcHandlers()

    const result = await getHandler('transfer.getFolderConcurrency')(
      {},
      TRANSFER_DIRECTION.DOWNLOAD,
    )

    expect(result).toMatchObject({ success: true, value: 6 })
  })

  it('setSpeedLimit 写入方向限速并持久化实际生效值', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { setTransferSpeedLimit } = await import('../services/transfer/index.js')
    vi.mocked(setTransferSpeedLimit).mockReturnValue(2048)
    setupTransferIpcHandlers()

    await getHandler('transfer.setSpeedLimit')({}, 4096, TRANSFER_DIRECTION.DOWNLOAD)

    expect(setTransferSpeedLimit).toHaveBeenCalledWith(TRANSFER_DIRECTION.DOWNLOAD, 4096)
    const { setTransferSettings } = await import('../stores/index.js')
    expect(setTransferSettings).toHaveBeenCalledWith({
      maxUploadConcurrency: 5,
      maxDownloadConcurrency: 5,
      maxUploadFolderConcurrency: 5,
      maxDownloadFolderConcurrency: 5,
      maxUploadBytesPerSecond: 0,
      maxDownloadBytesPerSecond: 2048,
    })
  })

  it('getSpeedLimit 返回当前方向配额', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { getTransferSpeedLimit } = await import('../services/transfer/index.js')
    vi.mocked(getTransferSpeedLimit).mockReturnValue(1024)
    setupTransferIpcHandlers()

    const result = await getHandler('transfer.getSpeedLimit')({}, TRANSFER_DIRECTION.UPLOAD)

    expect(getTransferSpeedLimit).toHaveBeenCalledWith(TRANSFER_DIRECTION.UPLOAD)
    expect(result).toMatchObject({ success: true, value: 1024 })
  })

  it('cancel 等待服务方法完成并返回 Result', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    setupTransferIpcHandlers()
    const gate = deferred()
    vi.mocked(transferService.cancel).mockImplementation(() => gate.promise)

    let settled = false
    const pending = getHandler('transfer.cancel')({}, 'task-1').then((result) => {
      settled = true
      return result
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(settled).toBe(false)

    gate.resolve()
    const result = await pending
    expect(result).toMatchObject({ success: true })
  })

  it('retry 等待服务方法完成并返回 Result', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    const { transferService } = await import('../services/transfer/index.js')
    setupTransferIpcHandlers()
    const gate = deferred()
    vi.mocked(transferService.retry).mockImplementation(() => gate.promise)

    let settled = false
    const pending = getHandler('transfer.retry')({}, 'task-1').then((result) => {
      settled = true
      return result
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(settled).toBe(false)

    gate.resolve()
    const result = await pending
    expect(result).toMatchObject({ success: true })
  })

  it('max 不是数字时返回 INVALID_CONFIG', async () => {
    const { setupTransferIpcHandlers } = await import('./transfer.js')
    setupTransferIpcHandlers()

    const result = await getHandler('transfer.setConcurrency')({}, '5', TRANSFER_DIRECTION.UPLOAD)

    expect(result).toMatchObject({ success: false, error: { code: 'INVALID_CONFIG' } })
  })
})
