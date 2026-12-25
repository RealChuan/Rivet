import { describe, expect, it, vi } from 'vitest'
import type { Entry } from '@shared/domain/entry.js'
import type { TransferProgressData, TransferTask } from '@shared/types/index.js'
import {
  FILE_TYPE,
  OPERATION_STATUS,
  TRANSFER_CONFIG,
  TRANSFER_DIRECTION,
} from '@shared/constants/index.js'
import { EVENT_CHANNEL } from '@shared/contract/events.contract.js'
import type { FileProvider } from '../providers/types.js'
import type {
  ExecutorHooks,
  TaskOutcome,
  TaskStatPort,
  TransferExecutor,
} from './executor-types.js'
import { FAKE_CAPABILITIES } from '../providers/test-utils/fake-provider.js'
import { ProgressAggregator } from './progress-aggregator.js'
import { TransferService } from './transfer-service.js'

function createTask(overrides: Partial<TransferTask> = {}): TransferTask {
  return {
    id: 't1',
    sessionId: 's1',
    direction: TRANSFER_DIRECTION.UPLOAD,
    localPath: '/local/a.txt',
    localDir: '/local',
    remotePath: '/remote/a.txt',
    itemName: 'a.txt',
    itemType: FILE_TYPE.FILE,
    status: OPERATION_STATUS.WAITING,
    fileSize: 10,
    transferredSize: 0,
    createdAt: 1,
    ...overrides,
  }
}

const provider: FileProvider = {
  kind: 'sftp',
  capabilities: FAKE_CAPABILITIES,
  connect: () => Promise.resolve(),
  disconnect: () => Promise.resolve(),
  ping: () => Promise.resolve(),
  list: () =>
    (async function* () {
      await Promise.resolve()
      for (const entry of [] as Entry[]) yield entry
    })(),
  stat: () => Promise.resolve({ name: '', kind: 'file', size: 0, mtime: 0, path: '/' }),
  mkdir: () => Promise.resolve(),
  remove: () => Promise.resolve(),
  rename: () => Promise.resolve(),
  openRead: () =>
    Promise.resolve({
      stream: new ReadableStream<Uint8Array>(),
      close: () => Promise.resolve(),
    }),
  openWrite: () =>
    Promise.resolve({
      stream: new WritableStream<Uint8Array>(),
      commit: () => Promise.resolve(),
      abort: () => Promise.resolve(),
    }),
}

interface HarnessOptions {
  executor?: TransferExecutor
  maxFinishedTasks?: number
}

function makeHarness(options: HarnessOptions = {}) {
  const sent: Array<[string, unknown]> = []
  const send = vi.fn((channel: string, payload: unknown) => {
    sent.push([channel, payload])
  })
  const progress = new ProgressAggregator({
    flushMs: 1000,
    send: (batch) => send(EVENT_CHANNEL.PROGRESS, batch),
  })
  const stat = vi.fn<TaskStatPort['stat']>(() => Promise.resolve({ size: 10 }))
  const readdir = vi.fn<TaskStatPort['readdir']>(() => Promise.resolve([]))
  const localFs: TaskStatPort = { stat, readdir }
  const cleanupLocalTemps = vi.fn()
  const providedExecutor = options.executor
  const execute = vi.fn<TransferExecutor['execute']>(
    providedExecutor
      ? (task, signal, hooks) => providedExecutor.execute(task, signal, hooks)
      : () => Promise.resolve({ kind: 'completed' }),
  )
  const executor: TransferExecutor = { execute }
  const service = new TransferService({
    getProvider: () => provider,
    executor,
    localFs,
    send,
    progress,
    cleanupLocalTemps,
    ...(options.maxFinishedTasks !== undefined
      ? { maxFinishedTasks: options.maxFinishedTasks }
      : {}),
  })

  const events = (channel: string): unknown[] =>
    sent.filter(([name]) => name === channel).map(([, payload]) => payload)

  return {
    service,
    execute,
    send,
    sent,
    events,
    localFs,
    stat,
    readdir,
    progress,
    cleanupLocalTemps,
  }
}

function resolved(outcome: TaskOutcome): Promise<TaskOutcome> {
  return Promise.resolve(outcome)
}

describe('TransferService.addTasks', () => {
  it('并发 addTasks 同一文件只入队一次，其余进 duplicates', async () => {
    const harness = makeHarness({
      executor: { execute: vi.fn(() => new Promise<TaskOutcome>(() => {})) },
    })

    const results = await Promise.all(
      Array.from({ length: 10 }, () => harness.service.addTasks([createTask()])),
    )

    expect(results.reduce((sum, result) => sum + result.added.length, 0)).toBe(1)
    expect(results.reduce((sum, result) => sum + result.duplicates.length, 0)).toBe(9)
    expect(harness.service.getTasks()).toHaveLength(1)
  })

  it('stat 失败仍保留任务，fileSize 为 0', async () => {
    const harness = makeHarness({
      executor: { execute: vi.fn(() => new Promise<TaskOutcome>(() => {})) },
    })
    harness.stat.mockRejectedValue(new Error('missing'))

    await harness.service.addTasks([createTask({ fileSize: 0 })])

    const tasks = harness.service.getTasks()
    expect(tasks).toHaveLength(1)
    expect(tasks[0]?.fileSize).toBe(0)
  })
})

describe('TransferService 状态机', () => {
  it('queued → running → completed，且完成前 flush 进度', async () => {
    let statusAtEntry: string | undefined
    let finish: ((outcome: TaskOutcome) => void) | undefined
    const execute = vi.fn<TransferExecutor['execute']>((task) => {
      statusAtEntry = task.status
      return new Promise<TaskOutcome>((resolve) => {
        finish = resolve
      })
    })
    const harness = makeHarness({ executor: { execute } })
    const flush = vi.spyOn(harness.progress, 'flush')

    await harness.service.addTasks([createTask()])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())
    expect(statusAtEntry).toBe(OPERATION_STATUS.RUNNING)

    finish?.({ kind: 'completed' })

    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
    expect(flush).toHaveBeenCalled()
    expect(harness.events(EVENT_CHANNEL.TASKS_COMPLETED)).toEqual([
      [expect.objectContaining({ taskId: 't1' })],
    ])
    expect(harness.service.hasActiveTasks()).toBe(false)
  })

  it('失败保留任务并发送 taskFailed，失败任务不算活跃', async () => {
    const harness = makeHarness({
      executor: { execute: vi.fn(() => resolved({ kind: 'failed', message: 'boom' })) },
    })
    const flush = vi.spyOn(harness.progress, 'flush')

    await harness.service.addTasks([createTask()])

    await vi.waitFor(() => {
      expect(harness.service.getTasks()[0]?.status).toBe(OPERATION_STATUS.FAILED)
    })
    expect(harness.service.getTasks()[0]?.errorMessage).toBe('boom')
    expect(flush).toHaveBeenCalled()
    expect(harness.events(EVENT_CHANNEL.TASKS_FAILED)).toEqual([
      [expect.objectContaining({ taskId: 't1', errorMessage: 'boom' })],
    ])
    expect(harness.service.hasActiveTasks()).toBe(false)
  })

  it('失败任务超过上限时淘汰最旧的并发送 taskRemoved', async () => {
    const harness = makeHarness({
      executor: { execute: vi.fn(() => resolved({ kind: 'failed', message: 'boom' })) },
      maxFinishedTasks: 2,
    })

    for (let index = 0; index < 3; index += 1) {
      await harness.service.addTasks([
        createTask({
          id: `t${index}`,
          localPath: `/local/${index}.txt`,
          remotePath: `/remote/${index}.txt`,
          createdAt: index,
        }),
      ])
      await vi.waitFor(() => {
        expect(harness.service.getTasks().find((task) => task.id === `t${index}`)?.status).toBe(
          OPERATION_STATUS.FAILED,
        )
      })
    }

    expect(harness.service.getTasks().map((task) => task.id)).toEqual(['t1', 't2'])
    expect(harness.events(EVENT_CHANNEL.TASKS_REMOVED)).toContainEqual(['t0'])
  })

  it('retry 把失败任务重新排队并执行', async () => {
    let attempt = 0
    const execute = vi.fn<TransferExecutor['execute']>(() => {
      attempt += 1
      return resolved(attempt === 1 ? { kind: 'failed', message: 'once' } : { kind: 'completed' })
    })
    const harness = makeHarness({ executor: { execute } })

    await harness.service.addTasks([createTask()])
    await vi.waitFor(() => {
      expect(harness.service.getTasks()[0]?.status).toBe(OPERATION_STATUS.FAILED)
    })

    await harness.service.retry('t1')

    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
    expect(execute).toHaveBeenCalledTimes(2)
  })
})

describe('TransferService 取消', () => {
  it('取消排队任务不启动 executor', async () => {
    const execute = vi.fn(() => new Promise<TaskOutcome>(() => {}))
    const harness = makeHarness({ executor: { execute } })
    harness.service.setConcurrency(1, TRANSFER_DIRECTION.UPLOAD)

    await harness.service.addTasks([createTask({ id: 't1' })])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    await harness.service.addTasks([
      createTask({ id: 't2', localPath: '/local/b.txt', remotePath: '/remote/b.txt' }),
    ])
    expect(harness.service.getTasks().find((task) => task.id === 't2')?.status).toBe(
      OPERATION_STATUS.WAITING,
    )

    await harness.service.cancel('t2')

    await vi.waitFor(() => {
      expect(harness.service.getTasks().map((task) => task.id)).toEqual(['t1'])
    })
    expect(execute).toHaveBeenCalledTimes(1)
    expect(harness.events(EVENT_CHANNEL.TASKS_REMOVED)).toContainEqual(['t2'])
  })

  it('取消运行中任务会 abort signal、移除任务并发送 taskRemoved', async () => {
    let observedSignal: AbortSignal | undefined
    const execute = vi.fn<TransferExecutor['execute']>((_task, signal) => {
      observedSignal = signal
      return new Promise<TaskOutcome>((resolve) => {
        signal.addEventListener('abort', () => resolve({ kind: 'cancelled' }), { once: true })
      })
    })
    const harness = makeHarness({ executor: { execute } })

    await harness.service.addTasks([createTask()])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())

    await harness.service.cancel('t1')

    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
    expect(observedSignal?.aborted).toBe(true)
    expect(harness.events(EVENT_CHANNEL.TASKS_REMOVED)).toContainEqual(['t1'])
  })

  it('cancelAll 指定方向时只取消该方向，保留其他方向与其他会话', async () => {
    const execute = vi.fn<TransferExecutor['execute']>((_task, signal) => {
      return new Promise<TaskOutcome>((resolve) => {
        signal.addEventListener('abort', () => resolve({ kind: 'cancelled' }), { once: true })
      })
    })
    const harness = makeHarness({ executor: { execute } })
    await harness.service.addTasks([
      createTask({ id: 's1-up', sessionId: 's1', direction: TRANSFER_DIRECTION.UPLOAD }),
      createTask({
        id: 's1-down',
        sessionId: 's1',
        direction: TRANSFER_DIRECTION.DOWNLOAD,
        localPath: '/local/d.txt',
        remotePath: '/remote/d.txt',
      }),
      createTask({
        id: 's2-up',
        sessionId: 's2',
        direction: TRANSFER_DIRECTION.UPLOAD,
        localPath: '/local/b.txt',
        remotePath: '/remote/b.txt',
      }),
    ])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(3))

    harness.service.cancelAll('s1', TRANSFER_DIRECTION.UPLOAD)

    await vi.waitFor(() => {
      expect(
        harness.service
          .getTasks()
          .map((task) => task.id)
          .sort(),
      ).toEqual(['s1-down', 's2-up'])
    })
  })

  it('cancelAll 不传方向时取消会话下的全部任务', async () => {
    const execute = vi.fn<TransferExecutor['execute']>((_task, signal) => {
      return new Promise<TaskOutcome>((resolve) => {
        signal.addEventListener('abort', () => resolve({ kind: 'cancelled' }), { once: true })
      })
    })
    const harness = makeHarness({ executor: { execute } })
    await harness.service.addTasks([
      createTask({ id: 's1-up', sessionId: 's1', direction: TRANSFER_DIRECTION.UPLOAD }),
      createTask({
        id: 's1-down',
        sessionId: 's1',
        direction: TRANSFER_DIRECTION.DOWNLOAD,
        localPath: '/local/d.txt',
        remotePath: '/remote/d.txt',
      }),
    ])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2))

    harness.service.cancelAll('s1')

    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
  })

  it('cancelAll 会立即移除排队中的任务', async () => {
    const execute = vi.fn<TransferExecutor['execute']>((_task, signal) => {
      return new Promise<TaskOutcome>((resolve) => {
        signal.addEventListener('abort', () => resolve({ kind: 'cancelled' }), { once: true })
      })
    })
    const harness = makeHarness({ executor: { execute } })
    harness.service.setConcurrency(1, TRANSFER_DIRECTION.UPLOAD)
    await harness.service.addTasks([createTask({ id: 't1' })])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    await harness.service.addTasks([
      createTask({ id: 't2', localPath: '/local/b.txt', remotePath: '/remote/b.txt' }),
      createTask({ id: 't3', localPath: '/local/c.txt', remotePath: '/remote/c.txt' }),
    ])
    expect(harness.service.getTasks().find((task) => task.id === 't2')?.status).toBe(
      OPERATION_STATUS.WAITING,
    )

    harness.service.cancelAll('s1', TRANSFER_DIRECTION.UPLOAD)

    expect(harness.events(EVENT_CHANNEL.TASKS_REMOVED)).toEqual([['t2', 't3']])
    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
    expect(harness.events(EVENT_CHANNEL.TASKS_REMOVED)).toContainEqual(['t1'])
  })
})

describe('TransferService 并发与本地辅助', () => {
  it('文件夹并发独立夹取，并驱动文件夹任务的窗口与在途配额', async () => {
    let observed: number | undefined
    const harness = makeHarness({
      executor: {
        execute: (_task, _signal, hooks) => {
          observed = hooks.getConcurrency()
          return Promise.resolve({ kind: 'completed' })
        },
      },
    })

    harness.service.setConcurrency(2, TRANSFER_DIRECTION.UPLOAD)
    harness.service.setFolderConcurrency(99, TRANSFER_DIRECTION.UPLOAD)
    expect(harness.service.getFolderConcurrency(TRANSFER_DIRECTION.UPLOAD)).toBe(
      TRANSFER_CONFIG.MAX_FOLDER_CONCURRENCY,
    )

    harness.service.setFolderConcurrency(0, TRANSFER_DIRECTION.UPLOAD)
    expect(harness.service.getFolderConcurrency(TRANSFER_DIRECTION.UPLOAD)).toBe(
      TRANSFER_CONFIG.MIN_CONCURRENCY,
    )

    harness.service.setFolderConcurrency(12, TRANSFER_DIRECTION.UPLOAD)
    await harness.service.addTasks([createTask({ itemType: FILE_TYPE.DIRECTORY })])
    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
    expect(observed).toBe(12)
  })

  it('文件夹子文件用独立配额，不被任务级并发卡住', async () => {
    const harness = makeHarness({
      executor: {
        execute: async (_task, signal, hooks) => {
          await hooks.acquire('op-a', signal)
          await hooks.acquire('op-b', signal)
          hooks.release('op-a')
          hooks.release('op-b')
          return { kind: 'completed' }
        },
      },
    })

    harness.service.setConcurrency(1, TRANSFER_DIRECTION.UPLOAD)
    harness.service.setFolderConcurrency(2, TRANSFER_DIRECTION.UPLOAD)

    await harness.service.addTasks([createTask({ itemType: FILE_TYPE.DIRECTORY })])
    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
  })

  it('setConcurrency 立即增大信号量容量', async () => {
    const execute = vi.fn(() => new Promise<TaskOutcome>(() => {}))
    const harness = makeHarness({ executor: { execute } })
    harness.service.setConcurrency(1, TRANSFER_DIRECTION.UPLOAD)

    await harness.service.addTasks([createTask({ id: 't1' })])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    await harness.service.addTasks([
      createTask({ id: 't2', localPath: '/local/b.txt', remotePath: '/remote/b.txt' }),
    ])
    expect(execute).toHaveBeenCalledTimes(1)

    harness.service.setConcurrency(2, TRANSFER_DIRECTION.UPLOAD)

    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2))
    expect(harness.service.getConcurrency(TRANSFER_DIRECTION.UPLOAD)).toBe(2)
  })

  it('checkLocalFiles 委托 localFs，读失败返回空数组', async () => {
    const harness = makeHarness()
    harness.readdir.mockResolvedValue([{ name: 'a.txt', size: 0, type: FILE_TYPE.FILE }])

    expect(await harness.service.checkLocalFiles('/local')).toEqual([
      { name: 'a.txt', size: 0, type: FILE_TYPE.FILE },
    ])

    harness.readdir.mockRejectedValue(new Error('denied'))
    expect(await harness.service.checkLocalFiles('/local')).toEqual([])
  })

  it('getLastDir/setLastDir 使用内存映射', () => {
    const harness = makeHarness()
    expect(harness.service.getLastDir('lastUploadDir')).toBeNull()
    harness.service.setLastDir('lastUploadDir', '/downloads')
    expect(harness.service.getLastDir('lastUploadDir')).toBe('/downloads')
  })

  it('执行器拿到的 hooks 可查询取消状态并上报操作进度', async () => {
    let hooks: ExecutorHooks | undefined
    let finish: ((outcome: TaskOutcome) => void) | undefined
    const execute = vi.fn<TransferExecutor['execute']>((_task, _signal, passedHooks) => {
      hooks = passedHooks
      return new Promise<TaskOutcome>((resolve) => {
        finish = resolve
      })
    })
    const harness = makeHarness({ executor: { execute } })

    await harness.service.addTasks([createTask()])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())

    hooks?.reportOperation({
      id: 'op1',
      itemName: 'a.txt',
      type: 'upload',
      transferredSize: 5,
      fileSize: 10,
      status: OPERATION_STATUS.RUNNING,
    })
    hooks?.report({ taskId: 't1', transferredSize: 5 })
    hooks?.reportOperation({
      id: 'op1',
      itemName: 'a.txt',
      type: 'upload',
      transferredSize: 8,
      fileSize: 10,
      status: OPERATION_STATUS.RUNNING,
    })
    hooks?.report({ taskId: 't1', transferredSize: 8 })
    harness.progress.flush()

    expect(harness.events(EVENT_CHANNEL.PROGRESS).at(-1)).toEqual([
      expect.objectContaining({
        taskId: 't1',
        transferredSize: 8,
        activeOperations: [expect.objectContaining({ id: 'op1', transferredSize: 8 })],
      }),
    ])
    expect(harness.service.getTasks()[0]?.transferredSize).toBe(0)
    expect(hooks?.isCancelled('t1')).toBe(false)

    await harness.service.cancel('t1')
    expect(hooks?.isCancelled('t1')).toBe(true)
    finish?.({ kind: 'cancelled' })
    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
  })
})

describe('TransferService 进度载荷', () => {
  it('把 scanCompleted 与 activeOperations 一起带给渲染层', async () => {
    const executor: TransferExecutor = {
      execute: (_task, _signal, hooks) => {
        hooks.reportOperation({
          id: 'op-1',
          itemName: 'a.txt',
          type: 'upload',
          transferredSize: 1,
          fileSize: 2,
          status: OPERATION_STATUS.RUNNING,
        })
        hooks.report({
          taskId: 't1',
          transferredSize: 1,
          totalFileCount: 2,
          completedFileCount: 1,
          scanCompleted: true,
        })
        return Promise.resolve<TaskOutcome>({ kind: 'completed' })
      },
    }
    const harness = makeHarness({ executor })

    await harness.service.addTasks([createTask({ itemType: FILE_TYPE.DIRECTORY })])
    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))

    const batches = harness.events(EVENT_CHANNEL.PROGRESS) as TransferProgressData[][]
    const payload = batches.flat().find((data) => data.scanCompleted === true)

    expect(payload).toMatchObject({ scanCompleted: true, totalFileCount: 2 })
    expect(payload?.activeOperations?.[0]?.itemName).toBe('a.txt')
  })

  it('子操作登记后立刻进入进度快照，不必等到下一个数据块', async () => {
    let hooks: ExecutorHooks | undefined
    const executor: TransferExecutor = {
      execute: (_task, signal, executorHooks) =>
        new Promise<TaskOutcome>((resolve) => {
          hooks = executorHooks
          signal.addEventListener('abort', () => resolve({ kind: 'cancelled' }), { once: true })
        }),
    }
    const harness = makeHarness({ executor })

    await harness.service.addTasks([createTask({ itemType: FILE_TYPE.DIRECTORY })])
    await vi.waitFor(() => expect(hooks).toBeDefined())

    hooks?.reportOperation({
      id: 'op-1',
      itemName: 'a.txt',
      type: 'upload',
      transferredSize: 0,
      fileSize: 2,
      status: OPERATION_STATUS.RUNNING,
    })
    harness.progress.flush()

    // 没有后续 report 也必须能拿到这条子操作，否则聚合窗口里会出现空列表。
    const batches = harness.events(EVENT_CHANNEL.PROGRESS) as TransferProgressData[][]
    expect(batches.at(-1)?.[0]?.activeOperations?.map((op) => op.id)).toEqual(['op-1'])

    await harness.service.cancel('t1')
    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))
  })
})

describe('TransferService 暂停与继续', () => {
  it('暂停运行中的下载：保留任务、状态变为 paused 并发出状态事件', async () => {
    const execute = vi.fn<TransferExecutor['execute']>(() => new Promise<TaskOutcome>(() => {}))
    const harness = makeHarness({ executor: { execute } })
    await harness.service.addTasks([createTask({ direction: TRANSFER_DIRECTION.DOWNLOAD })])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())

    await harness.service.pause('t1')

    expect(harness.service.getTasks()[0]?.status).toBe(OPERATION_STATUS.PAUSED)
    expect(harness.events(EVENT_CHANNEL.TASKS_STATUS_CHANGED)).toEqual([
      [{ taskId: 't1', status: OPERATION_STATUS.PAUSED }],
    ])
  })

  it('继续把暂停任务放回等待队列', async () => {
    const execute = vi.fn<TransferExecutor['execute']>(() => new Promise<TaskOutcome>(() => {}))
    const harness = makeHarness({ executor: { execute } })
    await harness.service.addTasks([createTask({ direction: TRANSFER_DIRECTION.DOWNLOAD })])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())
    await harness.service.pause('t1')

    await harness.service.resume('t1')

    // 并发槽空闲时 schedule 会立刻重新起跑，所以这里断言的是"离开暂停"而不是停在 waiting。
    expect(harness.service.getTasks()[0]?.status).toBe(OPERATION_STATUS.RUNNING)
    expect(harness.events(EVENT_CHANNEL.TASKS_STATUS_CHANGED)).toContainEqual([
      {
        taskId: 't1',
        status: OPERATION_STATUS.WAITING,
      },
    ])
  })

  it('上传任务不可暂停', async () => {
    const execute = vi.fn<TransferExecutor['execute']>(() => new Promise<TaskOutcome>(() => {}))
    const harness = makeHarness({ executor: { execute } })
    await harness.service.addTasks([createTask()])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())

    await harness.service.pause('t1')

    expect(harness.service.getTasks()[0]?.status).toBe(OPERATION_STATUS.RUNNING)
  })

  it('执行器返回 paused 时任务留在列表里', async () => {
    const harness = makeHarness({
      executor: { execute: vi.fn(() => resolved({ kind: 'paused' })) },
    })
    await harness.service.addTasks([createTask({ direction: TRANSFER_DIRECTION.DOWNLOAD })])

    await vi.waitFor(() =>
      expect(harness.service.getTasks()[0]?.status).toBe(OPERATION_STATUS.PAUSED),
    )
  })
})

describe('TransferService 移除任务时的半成品清理', () => {
  it('移除暂停中的下载任务会触发本地清理', async () => {
    const execute = vi.fn<TransferExecutor['execute']>(() => new Promise<TaskOutcome>(() => {}))
    const harness = makeHarness({ executor: { execute } })
    await harness.service.addTasks([createTask({ direction: TRANSFER_DIRECTION.DOWNLOAD })])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())
    await harness.service.pause('t1')

    await harness.service.cancel('t1')

    expect(harness.service.getTasks()).toHaveLength(0)
    expect(harness.cleanupLocalTemps).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }))
  })

  it('取消从未开始的排队下载任务不触发本地清理', async () => {
    const execute = vi.fn<TransferExecutor['execute']>(() => new Promise<TaskOutcome>(() => {}))
    const harness = makeHarness({ executor: { execute } })
    harness.service.setConcurrency(1, TRANSFER_DIRECTION.DOWNLOAD)
    await harness.service.addTasks([
      createTask({ id: 't1', direction: TRANSFER_DIRECTION.DOWNLOAD }),
    ])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())
    await harness.service.addTasks([
      createTask({
        id: 't2',
        direction: TRANSFER_DIRECTION.DOWNLOAD,
        localPath: '/local/b.txt',
        remotePath: '/remote/b.txt',
      }),
    ])

    await harness.service.cancel('t2')

    expect(harness.service.getTasks().map((task) => task.id)).toEqual(['t1'])
    expect(harness.cleanupLocalTemps).not.toHaveBeenCalled()
  })

  it('正常完成的任务不触发清理', async () => {
    const harness = makeHarness()
    await harness.service.addTasks([createTask({ direction: TRANSFER_DIRECTION.DOWNLOAD })])

    await vi.waitFor(() => expect(harness.service.getTasks()).toHaveLength(0))

    expect(harness.cleanupLocalTemps).not.toHaveBeenCalled()
  })
})

describe('TransferService 退出收尾', () => {
  it('中止在途传输并逐个清理半成品', async () => {
    const signals: AbortSignal[] = []
    const execute = vi.fn<TransferExecutor['execute']>((_task, signal) => {
      signals.push(signal)
      return new Promise<TaskOutcome>(() => {})
    })
    const harness = makeHarness({ executor: { execute } })
    await harness.service.addTasks([
      createTask({ id: 't1', direction: TRANSFER_DIRECTION.DOWNLOAD }),
      createTask({
        id: 't2',
        direction: TRANSFER_DIRECTION.DOWNLOAD,
        localPath: '/local/b.txt',
        remotePath: '/remote/b.txt',
      }),
    ])
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2))

    await harness.service.shutdown()

    expect(signals.every((signal) => signal.aborted)).toBe(true)
    expect(harness.cleanupLocalTemps).toHaveBeenCalledTimes(2)
  })
})
