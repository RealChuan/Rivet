import { useTranslation } from 'react-i18next'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import { logger } from '../../../utils/index.js'
import { useSessionStore } from '../../session/stores/session.js'
import { useDirectoryInvalidation } from './use-directory-invalidation.js'

interface FileOperationResult {
  execute: <T>(operation: () => Promise<T>) => Promise<T | undefined>
  runAction: (operation: () => Promise<void>, messages: FileActionMessages) => Promise<boolean>
}

interface FileActionMessages {
  success: string
  /** 把已本地化的失败原因拼成最终提示 */
  failure: (reason: string) => string
}

export function useFileOperation(sessionId: string): FileOperationResult {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)
  const { invalidateSession } = useDirectoryInvalidation()
  const setOperating = useSessionStore((state) => state.setOperating)

  async function execute<T>(operation: () => Promise<T>): Promise<T | undefined> {
    setOperating(sessionId, true)
    try {
      return await operation()
    } catch (e) {
      logger.catch(e)
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, e) })
      return undefined
    } finally {
      setOperating(sessionId, false)
    }
  }

  async function runAction(
    operation: () => Promise<void>,
    messages: FileActionMessages,
  ): Promise<boolean> {
    const result = await execute(async () => {
      try {
        await operation()
      } catch (error) {
        addToast({
          type: TOAST_TYPE.ERROR,
          message: messages.failure(resolveErrorMessage(t, error)),
        })
        return false
      }

      addToast({ type: TOAST_TYPE.SUCCESS, message: messages.success })
      await invalidateSession(sessionId)
      return true
    })
    return result ?? false
  }

  return { execute, runAction }
}
