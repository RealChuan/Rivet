import type {
  OperationStatus,
  ConflictAction,
  TransferDirection,
  TransferOperationType,
} from '../constants/transfer.js'
import type { FileType } from '../constants/ui.js'
import type { ErrorCode } from '../domain/error.js'

export interface TransferTask {
  id: string
  sessionId: string
  direction: TransferDirection
  localPath: string
  localDir?: string | undefined
  remotePath: string
  itemName: string
  itemType: FileType
  status: OperationStatus
  conflictAction?: ConflictAction | undefined
  renamedName?: string | undefined
  fileSize: number
  transferredSize: number
  speed?: number | undefined
  createdAt: number
  startedAt?: number | undefined
  errorMessage?: string | undefined
  /** 失败任务的错误码；用户可见文案按它翻译，`errorMessage` 只作技术详情。 */
  errorCode?: ErrorCode | undefined
  totalFileCount?: number | undefined
  completedFileCount?: number | undefined
  activeFileCount?: number | undefined
  waitingFileCount?: number | undefined
  /** 目录扫描是否结束。在此之前 `totalFileCount` 只是“已发现”的数量，不是总数。 */
  scanCompleted?: boolean | undefined
  /** 下载首次解析冲突后确定的落盘路径；续传沿用它，不再重新判定冲突。 */
  resolvedLocalPath?: string | undefined
  /**
   * 本次是「继续/重试」而不是首次执行：下载会跳过已完成的文件，
   * 并从 `.rivet-download` 半成品的字节数接着传。
   */
  resumeDownload?: boolean | undefined
}

export interface UploadOperation {
  id: string
  parentTaskId: string
  type: TransferOperationType
  localPath?: string
  remotePath: string
  itemName: string
  status: OperationStatus
  fileSize?: number
  transferredSize: number
  startedAt?: number | undefined
  errorMessage?: string | undefined
}

export interface OperationProgressInfo {
  id: string
  itemName: string
  type: TransferOperationType
  transferredSize: number
  fileSize?: number
  status: OperationStatus
  startedAt?: number
  speed?: number
}

export interface TransferProgressData {
  taskId: string
  transferredSize: number
  fileSize?: number
  speed?: number
  totalFileCount?: number
  completedFileCount?: number | undefined
  activeFileCount?: number | undefined
  waitingFileCount?: number | undefined
  /** 目录扫描是否结束。在此之前 `totalFileCount` 只是“已发现”的数量，不是总数。 */
  scanCompleted?: boolean
  activeOperations?: OperationProgressInfo[]
}

export interface ConflictItem {
  localPath: string
  remotePath: string
  itemName: string
  itemType: FileType
  remoteFileType: FileType
}

export interface ConflictResolution {
  localPath: string
  action: ConflictAction
  newName?: string
}

export interface DeduplicateResult {
  added: TransferTask[]
  duplicates: TransferTask[]
}

/** 任务终态（取消不算）：通知与日志共用。 */
export type TransferOutcome = 'completed' | 'failed'

export interface LocalFileInfo {
  name: string
  size: number
  type: FileType
}
