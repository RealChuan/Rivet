import { TRANSFER_DIRECTION } from '@shared/constants/index.js'
import { transferContract } from '@shared/contract/transfer.contract.js'
import { ok } from '@shared/domain/result.js'
import {
  getTransferSpeedLimit,
  setTransferSpeedLimit,
  transferService,
} from '../services/transfer/index.js'
import { getTransferSettings, setTransferSettings } from '../stores/index.js'
import { registerContract } from './register.js'

export function setupTransferIpcHandlers(): void {
  registerContract(transferContract, {
    'transfer.add': async (tasks) => ok(await transferService.addTasks(tasks)),
    'transfer.cancel': async (taskId) => {
      await transferService.cancel(taskId)
      return ok(undefined)
    },
    'transfer.cancelAll': (sessionId, direction) => {
      transferService.cancelAll(sessionId, direction)
      return ok(undefined)
    },
    'transfer.retry': async (taskId) => {
      await transferService.retry(taskId)
      return ok(undefined)
    },
    'transfer.retryAll': (sessionId) => {
      transferService.retryAll(sessionId)
      return ok(undefined)
    },
    'transfer.pause': async (taskId) => {
      await transferService.pause(taskId)
      return ok(undefined)
    },
    'transfer.resume': async (taskId) => {
      await transferService.resume(taskId)
      return ok(undefined)
    },
    'transfer.getTasks': (sessionId) => ok(transferService.getTasks(sessionId)),
    'transfer.getConcurrency': (direction) => ok(transferService.getConcurrency(direction)),
    'transfer.setConcurrency': (max, direction) => {
      transferService.setConcurrency(max, direction)
      const current = getTransferSettings()
      const value = transferService.getConcurrency(direction)
      return setTransferSettings(
        direction === TRANSFER_DIRECTION.UPLOAD
          ? { ...current, maxUploadConcurrency: value }
          : { ...current, maxDownloadConcurrency: value },
      )
    },
    'transfer.getFolderConcurrency': (direction) =>
      ok(transferService.getFolderConcurrency(direction)),
    'transfer.setFolderConcurrency': (max, direction) => {
      transferService.setFolderConcurrency(max, direction)
      const current = getTransferSettings()
      const value = transferService.getFolderConcurrency(direction)
      return setTransferSettings(
        direction === TRANSFER_DIRECTION.UPLOAD
          ? { ...current, maxUploadFolderConcurrency: value }
          : { ...current, maxDownloadFolderConcurrency: value },
      )
    },
    'transfer.getSpeedLimit': (direction) => ok(getTransferSpeedLimit(direction)),
    'transfer.setSpeedLimit': (bytesPerSecond, direction) => {
      const current = getTransferSettings()
      const value = setTransferSpeedLimit(direction, bytesPerSecond)
      return setTransferSettings(
        direction === TRANSFER_DIRECTION.UPLOAD
          ? { ...current, maxUploadBytesPerSecond: value }
          : { ...current, maxDownloadBytesPerSecond: value },
      )
    },
    'transfer.checkLocalFiles': async (localDir) =>
      ok(await transferService.checkLocalFiles(localDir)),
    'transfer.getLastDir': (key) => ok(transferService.getLastDir(key)),
    'transfer.setLastDir': (key, dir) => {
      transferService.setLastDir(key, dir)
      return ok(undefined)
    },
  })
}
