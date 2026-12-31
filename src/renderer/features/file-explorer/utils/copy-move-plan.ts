import type { ConflictAction } from '@shared/constants/index.js'
import type { FileInfo } from '@shared/types/index.js'
import { CONFLICT_ACTION, FILE_OPERATION, FILE_TYPE } from '@shared/constants/index.js'
import { generateUniqueFilename, getParentPath, isSubPath, joinPaths } from '@shared/utils/index.js'
import type { ConflictItem } from '../components/ConflictDialog.js'

export type CopyMoveOperation = typeof FILE_OPERATION.COPY | typeof FILE_OPERATION.MOVE

/** 目录条目不能复制/移动到自身或自己的子目录。 */
export function hasSelfContainedTarget(files: readonly FileInfo[], targetDirPath: string): boolean {
  return files.some(
    (file) => file.type === FILE_TYPE.DIRECTORY && isSubPath(file.absolutePath, targetDirPath),
  )
}

/** 移动到条目当前所在目录是空操作，提前过滤。 */
export function filterMoveCandidates(
  files: readonly FileInfo[],
  operation: CopyMoveOperation,
  targetDirPath: string,
): FileInfo[] {
  if (operation !== FILE_OPERATION.MOVE) return [...files]
  return files.filter((file) => getParentPath(file.absolutePath) !== targetDirPath)
}

/** 目标目录已有同名条目且不是“复制回原目录”时报告冲突。 */
export function detectCopyMoveConflicts(
  candidates: readonly FileInfo[],
  targetFiles: readonly FileInfo[],
  targetDirPath: string,
): ConflictItem[] {
  const existingFiles = new Map(targetFiles.map((file) => [file.name, file]))
  const conflicts: ConflictItem[] = []
  for (const file of candidates) {
    const existingFile = existingFiles.get(file.name)
    const isSelfTarget = joinPaths(targetDirPath, file.name) === file.absolutePath
    if (existingFile && !isSelfTarget) {
      conflicts.push({ sourceFile: file, targetFile: existingFile, targetExists: true })
    }
  }
  return conflicts
}

export interface CopyMovePlanItem {
  file: FileInfo
  targetPath: string
}

export interface CopyMoveResolution {
  strategy: ConflictAction
}

export interface PlanCopyMoveItemsOptions {
  files: readonly FileInfo[]
  targetDirPath: string
  existingNames: ReadonlySet<string>
  resolutions: ReadonlyMap<string, CopyMoveResolution>
}

/** 把用户决议与目标目录现状换算成每个条目的最终目标路径。 */
export function planCopyMoveItems({
  files,
  targetDirPath,
  existingNames,
  resolutions,
}: PlanCopyMoveItemsOptions): CopyMovePlanItem[] {
  const taken = new Set(existingNames)
  const items: CopyMovePlanItem[] = []

  for (const file of files) {
    const defaultTargetPath = joinPaths(targetDirPath, file.name)
    const resolution = resolutions.get(file.absolutePath)
    let targetPath = defaultTargetPath

    if (defaultTargetPath === file.absolutePath) {
      const uniqueName = generateUniqueFilename(file.name)
      targetPath = joinPaths(targetDirPath, uniqueName)
      taken.add(uniqueName)
    } else if (resolution) {
      if (resolution.strategy === CONFLICT_ACTION.SKIP) continue
      if (resolution.strategy === CONFLICT_ACTION.KEEP_BOTH) {
        const uniqueName = generateUniqueFilename(file.name)
        targetPath = joinPaths(targetDirPath, uniqueName)
        taken.add(uniqueName)
      }
    } else if (taken.has(file.name)) {
      const uniqueName = generateUniqueFilename(file.name)
      targetPath = joinPaths(targetDirPath, uniqueName)
      taken.add(uniqueName)
    }

    items.push({ file, targetPath })
  }

  return items
}
