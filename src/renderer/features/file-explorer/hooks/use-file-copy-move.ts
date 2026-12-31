import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ERROR_CODE, FILE_OPERATION, type FileType, TOAST_TYPE } from '@shared/constants/index.js'
import {
  createErrorInfo,
  err,
  type BatchOperationFailure,
  type CopyMoveItem,
  type ErrorInfo,
  type FileInfo,
  isOk,
  ok,
  type Result,
} from '@shared/types/index.js'
import { protocolApi } from '../../../api/protocol.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import { logger } from '../../../utils/index.js'
import { type ConflictItem, type ConflictResolution } from '../components/ConflictDialog.js'
import { CLIPBOARD_MODE, useFileClipboardStore } from '../stores/clipboard.js'
import {
  detectCopyMoveConflicts,
  filterMoveCandidates,
  hasSelfContainedTarget,
  planCopyMoveItems,
  type CopyMoveOperation,
} from '../utils/copy-move-plan.js'
import { directoryEntryOf } from '../utils/directory-entry.js'
import { batchFailureMessage, batchFailuresOf } from '../utils/file-operation-outcome.js'
import { useDirectoryInvalidation } from './use-directory-invalidation.js'
import { useFileOperation } from './use-file-operation.js'

const EMPTY_PATHS: ReadonlySet<string> = new Set()

export interface UseFileCopyMoveReturn {
  /** 打开“复制到...”目标目录对话框 */
  handleCopyTo: (files: FileInfo[]) => void
  /** 打开“快速复制到...”目标目录对话框（仅 SFTP，服务端 `cp -a`） */
  handleFastCopyTo: (files: FileInfo[]) => void
  /** 打开“移动到...”目标目录对话框 */
  handleMoveTo: (files: FileInfo[]) => void
  /** 复制到内建剪贴板 */
  handleCopy: (files: FileInfo[]) => void
  /** 剪切到内建剪贴板 */
  handleCut: (files: FileInfo[]) => void
  /** 粘贴到指定目录 */
  handlePaste: (targetPath: string) => Promise<Result<void, ErrorInfo>>
  canPaste: boolean
  /** 剪贴板中被剪切的条目，供各布局置灰 */
  cutPaths: ReadonlySet<string>
  handleSelectTargetFolder: (targetDir: FileInfo) => Promise<Result<void, ErrorInfo>>
  handleConflictResolution: (
    resolutions: ConflictResolution[],
    operation?: CopyMoveOperation | null,
    files?: FileInfo[],
    targetDir?: FileInfo | null,
  ) => Promise<void>
  targetFolderDialogOpen: boolean
  conflictDialogOpen: boolean
  conflicts: ConflictItem[]
  pendingOperation: CopyMoveOperation | null | undefined
  pendingFiles: FileInfo[]
  pendingTargetDir: FileInfo | null | undefined
  /** 关闭“复制/移动到...”对话框并放弃本次待处理操作。 */
  closeTargetFolderDialog: () => void
  /** 关闭冲突对话框并清理待处理状态。 */
  closeConflictDialog: () => void
}

export const useFileCopyMove = (sessionId: string): UseFileCopyMoveReturn => {
  const { t } = useTranslation()
  const { invalidateSession } = useDirectoryInvalidation()
  const addToast = useUiStore((state) => state.addToast)
  const { execute } = useFileOperation(sessionId)

  const clipboardSessionId = useFileClipboardStore((state) => state.sessionId)
  const clipboardMode = useFileClipboardStore((state) => state.mode)
  const clipboardFiles = useFileClipboardStore((state) => state.files)
  const setClipboard = useFileClipboardStore((state) => state.setClipboard)
  const clearClipboard = useFileClipboardStore((state) => state.clear)

  const [targetFolderDialogOpen, setTargetFolderDialogOpen] = useState(false)
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false)
  const [pendingOperation, setPendingOperation] = useState<CopyMoveOperation | null>(null)
  const [pendingFiles, setPendingFiles] = useState<FileInfo[]>([])
  const [pendingTargetDir, setPendingTargetDir] = useState<FileInfo | null>(null)
  const [pendingFromClipboard, setPendingFromClipboard] = useState(false)
  /** 复制走服务端 `cp -a` 快路径；只由“快速复制到...”置位，其余入口一律重置。 */
  const [pendingFast, setPendingFast] = useState(false)
  const [conflicts, setConflicts] = useState<ConflictItem[]>([])
  const [targetFilesCache, setTargetFilesCache] = useState<Map<string, FileType>>(new Map())

  const canPaste = clipboardSessionId === sessionId && clipboardFiles.length > 0

  const resetPending = () => {
    setPendingOperation(null)
    setPendingFiles([])
    setPendingTargetDir(null)
    setPendingFromClipboard(false)
    setPendingFast(false)
    setConflicts([])
    setTargetFilesCache(new Map())
  }

  const closeTargetFolderDialog = () => {
    setTargetFolderDialogOpen(false)
    resetPending()
  }

  const closeConflictDialog = () => {
    setConflictDialogOpen(false)
    resetPending()
  }

  const cutPaths = useMemo(() => {
    if (clipboardMode !== CLIPBOARD_MODE.CUT || clipboardSessionId !== sessionId) {
      return EMPTY_PATHS
    }
    return new Set(clipboardFiles.map((file) => file.absolutePath))
  }, [clipboardFiles, clipboardMode, clipboardSessionId, sessionId])

  /** 目录对话框与粘贴共用的入口：校验、探测冲突、执行 */
  const runOperation = async (
    files: FileInfo[],
    operation: CopyMoveOperation,
    targetDir: FileInfo,
    fromClipboard = false,
    fast = false,
  ): Promise<Result<void, ErrorInfo>> => {
    if (files.length === 0) {
      return err(
        createErrorInfo(
          ERROR_CODE.INVALID_STATE,
          t(($) => $.error.noOperationPending),
        ),
      )
    }

    if (hasSelfContainedTarget(files, targetDir.absolutePath)) {
      const errorMessage =
        operation === FILE_OPERATION.COPY
          ? t(($) => $.toast.cannotCopyToSelf)
          : t(($) => $.toast.cannotMoveToSelf)
      return err(createErrorInfo(ERROR_CODE.SELF_CONTAINED, errorMessage))
    }

    // 移动到自身所在目录是空操作，Windows 下同样直接忽略。
    const candidates = filterMoveCandidates(files, operation, targetDir.absolutePath)

    if (candidates.length === 0) return ok(undefined)

    let targetFiles: FileInfo[]
    try {
      targetFiles = await protocolApi.list(sessionId, targetDir.absolutePath)
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to list target directory'
      return err(createErrorInfo(ERROR_CODE.LIST_FAILED, msg))
    }

    const existingTypes = new Map(targetFiles.map((f) => [f.name, f.type]))
    setTargetFilesCache(existingTypes)

    const foundConflicts = detectCopyMoveConflicts(candidates, targetFiles, targetDir.absolutePath)

    setTargetFolderDialogOpen(false)

    if (foundConflicts.length > 0) {
      setConflicts(foundConflicts)
      setPendingOperation(operation)
      setPendingFiles(candidates)
      setPendingTargetDir(targetDir)
      setPendingFromClipboard(fromClipboard)
      setPendingFast(fast)
      setConflictDialogOpen(true)
      return ok(undefined)
    }

    void executeOperation(
      candidates,
      targetDir,
      new Map(),
      existingTypes,
      operation,
      fromClipboard,
      fast,
    )

    return ok(undefined)
  }

  const handleCopyTo = (files: FileInfo[]) => {
    setPendingFiles(files)
    setPendingOperation(FILE_OPERATION.COPY)
    setPendingFromClipboard(false)
    setPendingFast(false)
    setTargetFolderDialogOpen(true)
  }

  const handleFastCopyTo = (files: FileInfo[]) => {
    setPendingFiles(files)
    setPendingOperation(FILE_OPERATION.COPY)
    setPendingFromClipboard(false)
    setPendingFast(true)
    setTargetFolderDialogOpen(true)
  }

  const handleMoveTo = (files: FileInfo[]) => {
    setPendingFiles(files)
    setPendingOperation(FILE_OPERATION.MOVE)
    setPendingFromClipboard(false)
    setPendingFast(false)
    setTargetFolderDialogOpen(true)
  }

  const handleCopy = (files: FileInfo[]) => {
    setClipboard(sessionId, CLIPBOARD_MODE.COPY, files)
  }

  const handleCut = (files: FileInfo[]) => {
    setClipboard(sessionId, CLIPBOARD_MODE.CUT, files)
  }

  const handlePaste = async (targetPath: string): Promise<Result<void, ErrorInfo>> => {
    if (!canPaste || !clipboardMode) {
      const error = createErrorInfo(
        ERROR_CODE.INVALID_STATE,
        t(($) => $.error.noOperationPending),
      )
      addToast({ type: TOAST_TYPE.ERROR, message: error.message })
      return err(error)
    }

    const operation =
      clipboardMode === CLIPBOARD_MODE.CUT ? FILE_OPERATION.MOVE : FILE_OPERATION.COPY
    const result = await runOperation(clipboardFiles, operation, directoryEntryOf(targetPath), true)

    if (!isOk(result)) {
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, result.error) })
    }

    return result
  }

  const executeOperation = async (
    files: FileInfo[],
    targetDir: FileInfo,
    resolutionsMap: Map<string, ConflictResolution>,
    existingNames?: Map<string, FileType>,
    operation?: CopyMoveOperation,
    fromClipboard = false,
    fast = false,
  ) => {
    const op = operation ?? pendingOperation
    const existingNamesSet = new Set<string>(existingNames?.keys() ?? [])

    const itemsToProcess = planCopyMoveItems({
      files,
      targetDirPath: targetDir.absolutePath,
      existingNames: existingNamesSet,
      resolutions: resolutionsMap,
    })

    logger.info(`[${op?.toUpperCase() ?? 'Unknown'}] Processing ${itemsToProcess.length} items`)

    return execute(async () => {
      const failedPrefix = fast
        ? t(($) => $.toast.fastCopyFailed)
        : op === FILE_OPERATION.COPY
          ? t(($) => $.toast.copyFailed)
          : t(($) => $.toast.moveFailed)
      const items: CopyMoveItem[] = itemsToProcess.map(({ file, targetPath }) => ({
        file,
        targetPath,
      }))
      let failures: BatchOperationFailure[] = []
      if (items.length > 0) {
        try {
          failures =
            op === FILE_OPERATION.COPY
              ? fast
                ? await protocolApi.copyFast(sessionId, items)
                : await protocolApi.copy(sessionId, items)
              : await protocolApi.move(sessionId, items)
        } catch (error) {
          failures = batchFailuresOf(
            items.map(({ file }) => file),
            error,
            op === FILE_OPERATION.COPY ? ERROR_CODE.COPY_ERROR : ERROR_CODE.MOVE_ERROR,
          )
        }
      }
      const succeeded = itemsToProcess.length - failures.length

      const failureMessage = batchFailureMessage(
        items.map(({ file }) => file),
        failures,
        failedPrefix,
        t,
      )
      if (failureMessage !== null) {
        addToast({ type: TOAST_TYPE.ERROR, message: failureMessage })
      } else if (fast) {
        addToast({ type: TOAST_TYPE.SUCCESS, message: t(($) => $.toast.fastCopySuccess) })
      } else if (op === FILE_OPERATION.COPY) {
        addToast({ type: TOAST_TYPE.SUCCESS, message: t(($) => $.toast.copySuccess) })
      } else {
        addToast({ type: TOAST_TYPE.SUCCESS, message: t(($) => $.toast.moveSuccess) })
      }

      // 剪切粘贴：有文件确实移动过（或全部成功/无失败）后清空剪贴板；全部失败时保留以便重试。
      if (fromClipboard && op === FILE_OPERATION.MOVE && (failures.length === 0 || succeeded > 0)) {
        clearClipboard()
      }

      if (succeeded > 0 || failures.length === 0) {
        await invalidateSession(sessionId)
      }
    })
  }

  const handleSelectTargetFolder = async (
    targetDir: FileInfo,
  ): Promise<Result<void, ErrorInfo>> => {
    if (!pendingOperation || pendingFiles.length === 0) {
      return err(
        createErrorInfo(
          ERROR_CODE.INVALID_STATE,
          t(($) => $.error.noOperationPending),
        ),
      )
    }

    const fromClipboard = pendingFromClipboard
    setPendingFromClipboard(false)

    const result = await runOperation(
      pendingFiles,
      pendingOperation,
      targetDir,
      fromClipboard,
      pendingFast,
    )
    if (isOk(result)) setTargetFolderDialogOpen(false)
    return result
  }

  const handleConflictResolution = async (
    resolutions: ConflictResolution[],
    operation?: CopyMoveOperation | null,
    files?: FileInfo[],
    targetDir?: FileInfo | null,
  ) => {
    const op = operation ?? pendingOperation
    const pendingFilesList = files ?? pendingFiles
    const pendingTargetDirValue = targetDir ?? pendingTargetDir
    const cache = new Map(targetFilesCache)

    if (!op || !pendingFilesList || pendingFilesList.length === 0 || !pendingTargetDirValue) {
      setConflictDialogOpen(false)
      resetPending()
      return
    }

    try {
      const resolutionsMap = new Map(resolutions.map((r) => [r.sourceFile.absolutePath, r]))
      setConflictDialogOpen(false)
      await executeOperation(
        pendingFilesList,
        pendingTargetDirValue,
        resolutionsMap,
        cache,
        op,
        pendingFromClipboard,
        pendingFast,
      )
    } finally {
      setConflictDialogOpen(false)
      resetPending()
    }
  }

  return {
    handleCopyTo,
    handleFastCopyTo,
    handleMoveTo,
    handleCopy,
    handleCut,
    handlePaste,
    canPaste,
    cutPaths,
    handleSelectTargetFolder,
    handleConflictResolution,
    targetFolderDialogOpen,
    conflictDialogOpen,
    conflicts,
    pendingOperation,
    pendingFiles,
    pendingTargetDir,
    closeTargetFolderDialog,
    closeConflictDialog,
  }
}

export default useFileCopyMove
