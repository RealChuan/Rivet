import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { clipboardApi } from '../../../api/clipboard.js'
import { mpvApi } from '../../../api/mpv.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'

export interface MpvPlayback {
  play: (paths: readonly string[], startPath: string) => Promise<void>
  copyAddress: (path: string) => Promise<void>
}

export function useMpvPlayback(sessionId: string): MpvPlayback {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)

  const play = useCallback(
    async (paths: readonly string[], startPath: string): Promise<void> => {
      try {
        await mpvApi.play(sessionId, paths, startPath)
      } catch (error) {
        addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
      }
    },
    [addToast, sessionId, t],
  )

  const copyAddress = useCallback(
    async (path: string): Promise<void> => {
      try {
        const address = await mpvApi.getPlayAddress(sessionId, path)
        await clipboardApi.writeText(address)
        addToast({ type: TOAST_TYPE.SUCCESS, message: t(($) => $.toast.mpvCopyAddressSuccess) })
      } catch (error) {
        addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
      }
    },
    [addToast, sessionId, t],
  )

  return { play, copyAddress }
}
