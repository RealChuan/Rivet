import type {
  BatchOperationFailure,
  ConnectRequest,
  CopyMoveItem,
  FileInfo,
  ListBucketsRequest,
  OperationResult,
  SystemInfo,
} from '@shared/types/index.js'
import { forwardAbort } from './abort.js'
import { unwrap } from './result.js'

export const protocolApi = {
  /**
   * 连接与 list/stat 同构：`requestId` 只用于把 AbortSignal 桥接成主进程取消。
   * 已经取消的 signal 不再发 IPC —— 否则取消会先于主进程登记到达，被丢弃后连接照常建起来。
   */
  connect: async (request: ConnectRequest, signal?: AbortSignal): Promise<OperationResult> => {
    signal?.throwIfAborted()
    const requestId = crypto.randomUUID()
    const dispose = forwardAbort(signal, () => {
      void protocolApi.cancel(requestId)
    })

    try {
      return unwrap(await window.electronAPI.protocol.connect(request, requestId))
    } finally {
      dispose()
    }
  },

  disconnect: async (sessionId: string, requestId?: string): Promise<void> => {
    unwrap(await window.electronAPI.protocol.disconnect(sessionId, requestId))
  },

  /** 连接对话框用：拿当前表单的端点与凭证列出可选的 S3 桶。 */
  listBuckets: async (request: ListBucketsRequest): Promise<string[]> =>
    unwrap(await window.electronAPI.protocol.listBuckets(request)),

  /**
   * 目录枚举。`requestId` 只用于把渲染层的 AbortSignal 桥接成主进程取消，
   * 不参与任何「结果是否陈旧」的判断——那由 TanStack Query 的 queryKey 负责。
   */
  list: async (
    sessionId: string,
    path: string,
    signal?: AbortSignal,
    limit?: number,
  ): Promise<FileInfo[]> => {
    const requestId = crypto.randomUUID()
    const dispose = forwardAbort(signal, () => {
      void protocolApi.cancel(requestId)
    })

    try {
      return unwrap(await window.electronAPI.protocol.list(sessionId, path, requestId, limit))
    } finally {
      dispose()
    }
  },

  /** 地址栏校验用；与 list 一样把 AbortSignal 桥接成主进程取消。 */
  stat: async (sessionId: string, path: string, signal?: AbortSignal): Promise<FileInfo> => {
    const requestId = crypto.randomUUID()
    const dispose = forwardAbort(signal, () => {
      void protocolApi.cancel(requestId)
    })

    try {
      return unwrap(await window.electronAPI.protocol.stat(sessionId, path, requestId))
    } finally {
      dispose()
    }
  },

  /** SFTP 专用：打开系统信息面板时按需探测。 */
  systemInfo: async (sessionId: string): Promise<SystemInfo> =>
    unwrap(await window.electronAPI.protocol.systemInfo(sessionId)),

  mkdir: async (sessionId: string, path: string): Promise<void> => {
    unwrap(await window.electronAPI.protocol.mkdir(sessionId, path))
  },

  rename: async (sessionId: string, file: FileInfo, newName: string): Promise<void> => {
    unwrap(await window.electronAPI.protocol.rename(sessionId, file, newName))
  },

  /** `mode` 是完整权限位；调用方负责保留 setuid/setgid/sticky。 */
  chmod: async (sessionId: string, file: FileInfo, mode: number): Promise<void> => {
    unwrap(await window.electronAPI.protocol.chmod(sessionId, file, mode))
  },

  delete: async (sessionId: string, files: FileInfo[]): Promise<BatchOperationFailure[]> =>
    unwrap(await window.electronAPI.protocol.delete(sessionId, files)),

  /** 仅 SFTP 目录：显式走服务端 `rm -rf`。 */
  deleteFast: async (sessionId: string, file: FileInfo): Promise<void> => {
    unwrap(await window.electronAPI.protocol.deleteFast(sessionId, file))
  },

  shareLink: async (sessionId: string, file: FileInfo, expiresInSeconds: number): Promise<string> =>
    unwrap(await window.electronAPI.protocol.shareLink(sessionId, file, expiresInSeconds)),

  copy: async (sessionId: string, items: CopyMoveItem[]): Promise<BatchOperationFailure[]> =>
    unwrap(await window.electronAPI.protocol.copy(sessionId, items)),

  /** 仅 SFTP：显式走服务端 `cp -a`。 */
  copyFast: async (sessionId: string, items: CopyMoveItem[]): Promise<BatchOperationFailure[]> =>
    unwrap(await window.electronAPI.protocol.copyFast(sessionId, items)),

  move: async (sessionId: string, items: CopyMoveItem[]): Promise<BatchOperationFailure[]> =>
    unwrap(await window.electronAPI.protocol.move(sessionId, items)),

  cancel: async (requestId: string): Promise<void> => {
    await window.electronAPI.protocol.cancel(requestId)
  },

  calculateFolderStats: async (sessionId: string, path: string): Promise<void> => {
    unwrap(await window.electronAPI.protocol.calculateFolderStats(sessionId, path))
  },

  cancelCalculateFolderStats: async (sessionId: string): Promise<void> => {
    await window.electronAPI.protocol.cancelCalculateFolderStats(sessionId)
  },

  onFolderStatsProgress: (
    callback: Parameters<typeof window.electronAPI.protocol.onFolderStatsProgress>[0],
  ) => window.electronAPI.protocol.onFolderStatsProgress(callback),

  onSessionDisconnected: (
    callback: Parameters<typeof window.electronAPI.protocol.onSessionDisconnected>[0],
  ) => window.electronAPI.protocol.onSessionDisconnected(callback),
}
