import type { AppError } from '../domain/error.js'
import type { FileInfo } from './file.js'

/** 批量文件操作中单条失败的结果；成功项不在列表中。 */
export interface BatchOperationFailure {
  path: string
  error: AppError
}

/** 批量复制/移动的单条目标。 */
export interface CopyMoveItem {
  file: FileInfo
  targetPath: string
}
