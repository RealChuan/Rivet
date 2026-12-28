import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileInfo } from '@shared/types/index.js'
import { TOAST_TYPE } from '@shared/constants/index.js'
import { imageApi } from '../../../api/image.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'

export function useSaveImage(sessionId: string, file: FileInfo, canSave: boolean) {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)
  const [saving, setSaving] = useState(false)

  const save = async (): Promise<void> => {
    if (!canSave || saving) return
    setSaving(true)
    try {
      const result = await imageApi.saveAs(sessionId, file)
      if (!result.canceled) {
        addToast({
          type: TOAST_TYPE.SUCCESS,
          message: t(($) => $.imageViewer.savedAs, { name: file.name }),
        })
      }
    } catch (error) {
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
    } finally {
      setSaving(false)
    }
  }

  return { saving, save }
}
