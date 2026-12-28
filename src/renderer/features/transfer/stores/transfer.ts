import { create } from 'zustand'
import type { OperationStatus, TransferDirection } from '@shared/constants/transfer.js'
import type { ErrorCode } from '@shared/domain/error.js'
import type {
  OperationProgressInfo,
  TransferProgressData,
  TransferTask,
} from '@shared/types/transfer.js'
import {
  OPERATION_STATUS,
  TRANSFER_CONFIG,
  TRANSFER_DIRECTION,
  TRANSFER_SCOPE,
  type TransferScope,
} from '@shared/constants/index.js'
import { queryKeys, queryClient } from '../../../api/query-client.js'
import { transferApi, transferEvents } from '../../../api/transfer.js'
import logger from '../../../utils/logger.js'
import { applyProgressBatch } from './transfer-progress-batch.js'

export function selectRunningTaskCount(state: TransferState): number {
  return state.tasks.filter(
    (t) => t.status === OPERATION_STATUS.RUNNING || t.status === OPERATION_STATUS.WAITING,
  ).length
}

/** Progress data separated from task list to avoid triggering list re-renders */
export interface TaskProgress {
  transferredSize: number
  speed?: number | undefined
  fileSize?: number | undefined
  totalFileCount?: number | undefined
  completedFileCount?: number | undefined
  activeFileCount?: number | undefined
  waitingFileCount?: number | undefined
  scanCompleted?: boolean | undefined
}

export interface TransferState {
  tasks: TransferTask[]
  taskProgress: Map<string, TaskProgress>
  activeOperations: Map<string, OperationProgressInfo[]>
  activeTab: TransferDirection
  scope: TransferScope
  maxUploadConcurrency: number
  maxDownloadConcurrency: number
  /** 文件夹任务内部的在途文件数，与任务级并发独立。 */
  maxUploadFolderConcurrency: number
  maxDownloadFolderConcurrency: number
  /** 方向限速，单位字节/秒；`0` 表示不限速。 */
  maxUploadBytesPerSecond: number
  maxDownloadBytesPerSecond: number

  setActiveTab: (direction: TransferDirection) => void
  setScope: (scope: TransferScope) => void
  setMaxUploadConcurrency: (value: number) => void
  setMaxDownloadConcurrency: (value: number) => void
  setMaxUploadFolderConcurrency: (value: number) => void
  setMaxDownloadFolderConcurrency: (value: number) => void
  setMaxUploadBytesPerSecond: (value: number) => void
  setMaxDownloadBytesPerSecond: (value: number) => void

  handleTasksEnqueued: (tasks: TransferTask[]) => void
  handleProgress: (batch: TransferProgressData[]) => void
  handleTasksCompleted: (
    items: {
      taskId: string
      transferredSize?: number | undefined
      fileSize?: number | undefined
    }[],
  ) => void
  handleTasksFailed: (
    items: {
      taskId: string
      errorMessage: string
      errorCode?: ErrorCode | undefined
    }[],
  ) => void
  handleTasksStatusChanged: (items: { taskId: string; status: OperationStatus }[]) => void
  handleTasksRemoved: (taskIds: string[]) => void

  restoreActiveTasks: () => Promise<void>
  loadConcurrency: () => Promise<void>
  loadSpeedLimits: () => Promise<void>
  startListening: () => () => void
}

/**
 * Build a state updater that applies a progress batch.
 * Returns the original state reference when nothing changed so Zustand skips re-renders.
 */
function applyBatchToState(
  batch: TransferProgressData[],
): (state: TransferState) => TransferState | Partial<TransferState> {
  return (state) => applyProgressBatch(state, batch) ?? state
}

/** 批量移除任务：一次 set 完成，避免大批量取消时逐条事件触发多次重渲染。 */
function removeTasksFromState(
  state: TransferState,
  taskIds: string[],
): TransferState | Partial<TransferState> {
  if (taskIds.length === 0) return state
  const removed = new Set(taskIds)
  const tasks = state.tasks.filter((task) => !removed.has(task.id))
  if (tasks.length === state.tasks.length) return state
  const taskProgress = new Map(state.taskProgress)
  const activeOperations = new Map(state.activeOperations)
  for (const taskId of removed) {
    taskProgress.delete(taskId)
    activeOperations.delete(taskId)
  }
  return { tasks, taskProgress, activeOperations }
}

export const useTransferStore = create<TransferState>((set, get) => ({
  tasks: [],
  taskProgress: new Map(),
  activeOperations: new Map(),
  activeTab: TRANSFER_DIRECTION.UPLOAD,
  scope: TRANSFER_SCOPE.CURRENT,
  maxUploadConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
  maxDownloadConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
  maxUploadFolderConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
  maxDownloadFolderConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
  maxUploadBytesPerSecond: TRANSFER_CONFIG.DEFAULT_SPEED_LIMIT,
  maxDownloadBytesPerSecond: TRANSFER_CONFIG.DEFAULT_SPEED_LIMIT,

  setActiveTab: (direction) => {
    set({ activeTab: direction })
  },

  setScope: (scope) => {
    set({ scope })
  },

  setMaxUploadConcurrency: (value) => {
    set({ maxUploadConcurrency: value })
    void transferApi.setConcurrency(value, TRANSFER_DIRECTION.UPLOAD).catch((error) => {
      logger.catch(error, { action: 'set-concurrency', direction: TRANSFER_DIRECTION.UPLOAD })
    })
  },

  setMaxDownloadConcurrency: (value) => {
    set({ maxDownloadConcurrency: value })
    void transferApi.setConcurrency(value, TRANSFER_DIRECTION.DOWNLOAD).catch((error) => {
      logger.catch(error, { action: 'set-concurrency', direction: TRANSFER_DIRECTION.DOWNLOAD })
    })
  },

  setMaxUploadFolderConcurrency: (value) => {
    set({ maxUploadFolderConcurrency: value })
    void transferApi.setFolderConcurrency(value, TRANSFER_DIRECTION.UPLOAD).catch((error) => {
      logger.catch(error, {
        action: 'set-folder-concurrency',
        direction: TRANSFER_DIRECTION.UPLOAD,
      })
    })
  },

  setMaxDownloadFolderConcurrency: (value) => {
    set({ maxDownloadFolderConcurrency: value })
    void transferApi.setFolderConcurrency(value, TRANSFER_DIRECTION.DOWNLOAD).catch((error) => {
      logger.catch(error, {
        action: 'set-folder-concurrency',
        direction: TRANSFER_DIRECTION.DOWNLOAD,
      })
    })
  },

  setMaxUploadBytesPerSecond: (value) => {
    set({ maxUploadBytesPerSecond: value })
    void transferApi.setSpeedLimit(value, TRANSFER_DIRECTION.UPLOAD).catch((error) => {
      logger.catch(error, { action: 'set-speed-limit', direction: TRANSFER_DIRECTION.UPLOAD })
    })
  },

  setMaxDownloadBytesPerSecond: (value) => {
    set({ maxDownloadBytesPerSecond: value })
    void transferApi.setSpeedLimit(value, TRANSFER_DIRECTION.DOWNLOAD).catch((error) => {
      logger.catch(error, { action: 'set-speed-limit', direction: TRANSFER_DIRECTION.DOWNLOAD })
    })
  },

  handleTasksEnqueued: (tasks) => {
    set((state) => {
      const taskProgress = new Map(state.taskProgress)
      for (const task of tasks) {
        taskProgress.set(task.id, {
          transferredSize: task.transferredSize,
          fileSize: task.fileSize > 0 ? task.fileSize : undefined,
        })
      }
      return {
        tasks: [...state.tasks, ...tasks],
        taskProgress,
      }
    })
  },

  handleProgress: (batch) => {
    // 主进程已按聚合窗口合并成批，渲染层只合并快照。
    set(applyBatchToState(batch))
  },

  handleTasksCompleted: (items) => {
    if (items.length === 0) return
    const finishedById = new Map(get().tasks.map((task) => [task.id, task]))
    const uploadSessionIds = new Set<string>()
    for (const item of items) {
      const task = finishedById.get(item.taskId)
      if (task?.direction === TRANSFER_DIRECTION.UPLOAD) uploadSessionIds.add(task.sessionId)
    }
    set((state) =>
      removeTasksFromState(
        state,
        items.map((item) => item.taskId),
      ),
    )
    // 上传会改变远端目录内容，完成后按会话失效列表缓存；下载不影响远端列表。
    for (const sessionId of uploadSessionIds) {
      void queryClient
        .invalidateQueries({ queryKey: queryKeys.session(sessionId) })
        .catch((error: unknown) => {
          logger.catch(error, { action: 'invalidate-after-upload', sessionId })
        })
    }
  },

  handleTasksFailed: (items) => {
    if (items.length === 0) return
    const failedById = new Map(items.map((item) => [item.taskId, item]))
    set((state) => {
      let changed = false
      const tasks = state.tasks.map((task) => {
        const failed = failedById.get(task.id)
        if (!failed) return task
        changed = true
        return {
          ...task,
          status: OPERATION_STATUS.FAILED,
          errorMessage: failed.errorMessage,
          errorCode: failed.errorCode,
        }
      })
      return changed ? { tasks } : state
    })
  },

  handleTasksStatusChanged: (items) => {
    if (items.length === 0) return
    const statusById = new Map(items.map((item) => [item.taskId, item.status]))
    set((state) => {
      let changed = false
      const tasks = state.tasks.map((task) => {
        const status = statusById.get(task.id)
        if (status === undefined || status === task.status) return task
        changed = true
        return { ...task, status }
      })
      return changed ? { tasks } : state
    })
  },

  handleTasksRemoved: (taskIds) => {
    set((state) => removeTasksFromState(state, taskIds))
  },

  /** 只接回仍在排队/运行的任务；失败任务是上次运行的残留，不恢复。 */
  restoreActiveTasks: async () => {
    let existingTasks: TransferTask[]
    try {
      existingTasks = await transferApi.getTasks()
    } catch (error) {
      logger.catch(error, { action: 'restore-active-tasks' })
      return
    }

    const activeTasks = existingTasks.filter(
      (task) =>
        task.status === OPERATION_STATUS.WAITING || task.status === OPERATION_STATUS.RUNNING,
    )
    if (activeTasks.length === 0) return

    set((state) => {
      const currentIds = new Set(state.tasks.map((t) => t.id))
      const newTasks = activeTasks.filter((t) => !currentIds.has(t.id))
      if (newTasks.length === 0) return state
      const taskProgress = new Map(state.taskProgress)
      for (const task of newTasks) {
        taskProgress.set(task.id, {
          transferredSize: task.transferredSize,
          fileSize: task.fileSize > 0 ? task.fileSize : undefined,
        })
      }
      return { tasks: [...state.tasks, ...newTasks], taskProgress }
    })
  },

  loadConcurrency: async () => {
    try {
      const [upload, download, uploadFolder, downloadFolder] = await Promise.all([
        transferApi.getConcurrency(TRANSFER_DIRECTION.UPLOAD),
        transferApi.getConcurrency(TRANSFER_DIRECTION.DOWNLOAD),
        transferApi.getFolderConcurrency(TRANSFER_DIRECTION.UPLOAD),
        transferApi.getFolderConcurrency(TRANSFER_DIRECTION.DOWNLOAD),
      ])
      set({
        maxUploadConcurrency: upload,
        maxDownloadConcurrency: download,
        maxUploadFolderConcurrency: uploadFolder,
        maxDownloadFolderConcurrency: downloadFolder,
      })
    } catch (error) {
      logger.catch(error, { action: 'load-concurrency' })
    }
  },

  loadSpeedLimits: async () => {
    try {
      const [upload, download] = await Promise.all([
        transferApi.getSpeedLimit(TRANSFER_DIRECTION.UPLOAD),
        transferApi.getSpeedLimit(TRANSFER_DIRECTION.DOWNLOAD),
      ])
      set({ maxUploadBytesPerSecond: upload, maxDownloadBytesPerSecond: download })
    } catch (error) {
      logger.catch(error, { action: 'load-speed-limits' })
    }
  },

  startListening: () => {
    const unsubs = [
      transferEvents.onTasksEnqueued((tasks) => get().handleTasksEnqueued(tasks)),
      transferEvents.onProgress((data) => get().handleProgress(data)),
      transferEvents.onTasksCompleted((items) => get().handleTasksCompleted(items)),
      transferEvents.onTasksFailed((items) => get().handleTasksFailed(items)),
      transferEvents.onTasksStatusChanged((items) => get().handleTasksStatusChanged(items)),
      transferEvents.onTasksRemoved((taskIds) => get().handleTasksRemoved(taskIds)),
    ]
    return () => unsubs.forEach((fn) => fn())
  },
}))
