import type { LastDirKey, TransferDirection } from '@shared/constants/index.js'
import type { LocalFileInfo, TransferTask } from '@shared/types/index.js'
import { unwrap } from './result.js'

export const transferApi = {
  add: async (
    tasks: TransferTask[],
  ): Promise<{ added: TransferTask[]; duplicates: TransferTask[] }> =>
    unwrap(await window.electronAPI.transfer.add(tasks)),

  cancel: async (taskId: string): Promise<void> => {
    unwrap(await window.electronAPI.transfer.cancel(taskId))
  },

  cancelAll: async (sessionId?: string, direction?: TransferDirection): Promise<void> => {
    unwrap(await window.electronAPI.transfer.cancelAll(sessionId, direction))
  },

  retry: async (taskId: string): Promise<void> => {
    unwrap(await window.electronAPI.transfer.retry(taskId))
  },

  retryAll: async (sessionId?: string): Promise<void> => {
    unwrap(await window.electronAPI.transfer.retryAll(sessionId))
  },

  pause: async (taskId: string): Promise<void> => {
    unwrap(await window.electronAPI.transfer.pause(taskId))
  },

  resume: async (taskId: string): Promise<void> => {
    unwrap(await window.electronAPI.transfer.resume(taskId))
  },

  getTasks: async (sessionId?: string): Promise<TransferTask[]> =>
    unwrap(await window.electronAPI.transfer.getTasks(sessionId)),

  getConcurrency: async (direction: TransferDirection): Promise<number> =>
    unwrap(await window.electronAPI.transfer.getConcurrency(direction)),

  setConcurrency: async (value: number, direction: TransferDirection): Promise<void> => {
    unwrap(await window.electronAPI.transfer.setConcurrency(value, direction))
  },

  getFolderConcurrency: async (direction: TransferDirection): Promise<number> =>
    unwrap(await window.electronAPI.transfer.getFolderConcurrency(direction)),

  setFolderConcurrency: async (value: number, direction: TransferDirection): Promise<void> => {
    unwrap(await window.electronAPI.transfer.setFolderConcurrency(value, direction))
  },

  /** 方向限速，单位字节/秒；`0` 表示不限速。 */
  getSpeedLimit: async (direction: TransferDirection): Promise<number> =>
    unwrap(await window.electronAPI.transfer.getSpeedLimit(direction)),

  setSpeedLimit: async (bytesPerSecond: number, direction: TransferDirection): Promise<void> => {
    unwrap(await window.electronAPI.transfer.setSpeedLimit(bytesPerSecond, direction))
  },

  checkLocalFiles: async (localDir: string): Promise<LocalFileInfo[]> =>
    unwrap(await window.electronAPI.transfer.checkLocalFiles(localDir)),

  getLastDir: async (key: LastDirKey): Promise<string | null> =>
    unwrap(await window.electronAPI.transfer.getLastDir(key)),

  setLastDir: async (key: LastDirKey, dir: string): Promise<void> => {
    unwrap(await window.electronAPI.transfer.setLastDir(key, dir))
  },
}

type TransferEventApi = typeof window.electronAPI.transfer

export const transferEvents = {
  onTasksEnqueued: (callback: Parameters<TransferEventApi['onTasksEnqueued']>[0]) =>
    window.electronAPI.transfer.onTasksEnqueued(callback),
  onProgress: (callback: Parameters<TransferEventApi['onProgress']>[0]) =>
    window.electronAPI.transfer.onProgress(callback),
  onTasksCompleted: (callback: Parameters<TransferEventApi['onTasksCompleted']>[0]) =>
    window.electronAPI.transfer.onTasksCompleted(callback),
  onTasksFailed: (callback: Parameters<TransferEventApi['onTasksFailed']>[0]) =>
    window.electronAPI.transfer.onTasksFailed(callback),
  onTasksStatusChanged: (callback: Parameters<TransferEventApi['onTasksStatusChanged']>[0]) =>
    window.electronAPI.transfer.onTasksStatusChanged(callback),
  onTasksRemoved: (callback: Parameters<TransferEventApi['onTasksRemoved']>[0]) =>
    window.electronAPI.transfer.onTasksRemoved(callback),
}
