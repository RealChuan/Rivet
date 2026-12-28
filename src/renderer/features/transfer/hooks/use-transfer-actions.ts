import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileType } from '@shared/constants/ui.js'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { TRANSFER_DIRECTION, type TransferDirection } from '@shared/constants/transfer.js'
import { FILE_TYPE } from '@shared/constants/ui.js'
import { transferApi } from '../../../api/transfer.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import logger from '../../../utils/logger.js'
import { useTransferStore } from '../stores/transfer.js'
import { resolveMixedConflicts } from '../utils/transfer-conflict-resolver.js'
import {
  buildDownloadTasksFromResolved,
  buildTransferTask,
  fetchRemoteFiles,
} from '../utils/transfer-task-builder.js'

interface UseTransferActionsReturn {
  startUpload: (
    localPaths: string[],
    sessionId: string,
    remoteDir: string,
    itemType?: FileType,
  ) => Promise<void>
  startMixedUpload: (
    filePaths: string[],
    folderPaths: string[],
    sessionId: string,
    remoteDir: string,
  ) => Promise<void>
  startDownload: (
    remoteItems: { path: string; name: string; type: FileType; size: number }[],
    sessionId: string,
    localDir: string,
  ) => Promise<void>
  cancelTask: (taskId: string) => Promise<void>
  cancelAll: (sessionId?: string, direction?: TransferDirection) => Promise<void>
  retryTask: (taskId: string) => Promise<void>
  retryAll: (sessionId?: string) => Promise<void>
  pauseTask: (taskId: string) => Promise<void>
  resumeTask: (taskId: string) => Promise<void>
}

export function useTransferActions(): UseTransferActionsReturn {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)
  const setActiveTab = useTransferStore((state) => state.setActiveTab)

  const startMixedUpload = useCallback(
    async (filePaths: string[], folderPaths: string[], sessionId: string, remoteDir: string) => {
      if (filePaths.length === 0 && folderPaths.length === 0) return

      try {
        const remoteFiles = await fetchRemoteFiles(sessionId, remoteDir)

        const result = await resolveMixedConflicts({
          filePaths,
          folderPaths,
          remoteFiles,
          remoteDir,
        })

        if (!result) return

        const tasks = [
          ...result.resolvedFilePaths.map((p) =>
            buildTransferTask(
              p.localPath,
              sessionId,
              remoteDir,
              FILE_TYPE.FILE,
              p.conflictAction,
              p.renamedName,
            ),
          ),
          ...result.resolvedFolderPaths.map((p) =>
            buildTransferTask(
              p.localPath,
              sessionId,
              remoteDir,
              FILE_TYPE.DIRECTORY,
              p.conflictAction,
              p.renamedName,
            ),
          ),
        ]

        let addResult: { added: unknown[]; duplicates: unknown[] }
        try {
          addResult = await transferApi.add(tasks)
        } catch (error) {
          logger.catch(error, { action: 'startMixedUpload.add' })
          addToast({ type: TOAST_TYPE.ERROR, message: t(($) => $.toast.uploadFailed) })
          return
        }

        if (addResult.duplicates.length > 0) {
          addToast({
            type: TOAST_TYPE.WARNING,
            message: t(($) => $.toast.uploadDuplicates, { count: addResult.duplicates.length }),
          })
        }

        setActiveTab(TRANSFER_DIRECTION.UPLOAD)
      } catch (error) {
        logger.catch(error, { action: 'startMixedUpload' })
        addToast({
          type: TOAST_TYPE.ERROR,
          message: `${t(($) => $.toast.uploadFailed)}: ${resolveErrorMessage(t, error)}`,
        })
      }
    },
    [addToast, setActiveTab, t],
  )

  const startUpload = useCallback(
    async (
      localPaths: string[],
      sessionId: string,
      remoteDir: string,
      itemType: FileType = FILE_TYPE.FILE,
    ) => {
      const filePaths = itemType === FILE_TYPE.FILE ? localPaths : []
      const folderPaths = itemType === FILE_TYPE.DIRECTORY ? localPaths : []
      return startMixedUpload(filePaths, folderPaths, sessionId, remoteDir)
    },
    [startMixedUpload],
  )

  const startDownload = async (
    remoteItems: { path: string; name: string; type: FileType; size: number }[],
    sessionId: string,
    localDir: string,
  ) => {
    if (remoteItems.length === 0) return

    try {
      const filePaths = remoteItems
        .filter((item) => item.type === FILE_TYPE.FILE)
        .map((item) => item.path)
      const folderPaths = remoteItems
        .filter((item) => item.type === FILE_TYPE.DIRECTORY)
        .map((item) => item.path)

      let localFiles: Awaited<ReturnType<typeof transferApi.checkLocalFiles>>
      try {
        localFiles = await transferApi.checkLocalFiles(localDir)
      } catch (error) {
        logger.catch(error, { action: 'startDownload.checkLocalFiles' })
        addToast({ type: TOAST_TYPE.ERROR, message: t(($) => $.toast.downloadFailed) })
        return
      }

      const result = await resolveMixedConflicts({
        filePaths,
        folderPaths,
        remoteFiles: localFiles,
        remoteDir: localDir,
      })

      if (!result) return

      const tasks = buildDownloadTasksFromResolved(remoteItems, result, sessionId, localDir)

      let addResult: { added: unknown[]; duplicates: unknown[] }
      try {
        addResult = await transferApi.add(tasks)
      } catch (error) {
        logger.catch(error, { action: 'startDownload.add' })
        addToast({ type: TOAST_TYPE.ERROR, message: t(($) => $.toast.downloadFailed) })
        return
      }

      if (addResult.duplicates.length > 0) {
        addToast({
          type: TOAST_TYPE.WARNING,
          message: t(($) => $.toast.downloadDuplicates, { count: addResult.duplicates.length }),
        })
      }

      setActiveTab(TRANSFER_DIRECTION.DOWNLOAD)
    } catch (error) {
      logger.catch(error, { action: 'startDownload' })
      addToast({
        type: TOAST_TYPE.ERROR,
        message: `${t(($) => $.toast.downloadFailed)}: ${resolveErrorMessage(t, error)}`,
      })
    }
  }

  const cancelTask = async (taskId: string) => {
    await transferApi.cancel(taskId)
  }

  const cancelAll = async (sessionId?: string, direction?: TransferDirection) => {
    await transferApi.cancelAll(sessionId, direction)
  }

  const retryTask = async (taskId: string) => {
    await transferApi.retry(taskId)
  }

  const retryAll = async (sessionId?: string) => {
    await transferApi.retryAll(sessionId)
  }

  const pauseTask = async (taskId: string) => {
    await transferApi.pause(taskId)
  }

  const resumeTask = async (taskId: string) => {
    await transferApi.resume(taskId)
  }

  return {
    startUpload,
    startMixedUpload,
    startDownload,
    cancelTask,
    cancelAll,
    retryTask,
    retryAll,
    pauseTask,
    resumeTask,
  }
}
