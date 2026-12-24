import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlayerSettings } from '@shared/types/index.js'
import { STORE_KEY, TOAST_TYPE } from '@shared/constants/index.js'
import { configApi } from '../../../api/config.js'
import { dialogApi } from '../../../api/dialog.js'
import { Button, Input } from '../../../components/ui/index.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import SettingsRow from './SettingsRow.js'

export const PlaybackSection = () => {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)
  const [mpvPath, setMpvPath] = useState('')
  const [argsText, setArgsText] = useState('')

  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<void> => {
      try {
        const loaded = await configApi.get<PlayerSettings>(STORE_KEY.PLAYER)
        if (cancelled || loaded === null) return
        if (
          typeof loaded.mpvPath === 'string' &&
          Array.isArray(loaded.mpvArgs) &&
          loaded.mpvArgs.every((arg) => typeof arg === 'string')
        ) {
          setMpvPath(loaded.mpvPath)
          setArgsText(loaded.mpvArgs.join('\n'))
        }
      } catch (error) {
        if (!cancelled) {
          addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [addToast, t])

  const save = async (nextPath: string, nextArgsText: string): Promise<void> => {
    const payload: PlayerSettings = {
      mpvPath: nextPath.trim(),
      mpvArgs: nextArgsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    }
    try {
      await configApi.set(STORE_KEY.PLAYER, payload)
      setMpvPath(payload.mpvPath)
      setArgsText(payload.mpvArgs.join('\n'))
    } catch (error) {
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
    }
  }

  const handleBrowse = async (): Promise<void> => {
    try {
      const result = await dialogApi.showOpenDialog({ properties: ['openFile'] })
      if (!result || result.canceled) return
      const selected = result.filePaths[0]
      if (selected === undefined) return
      setMpvPath(selected)
      await save(selected, argsText)
    } catch (error) {
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
    }
  }

  return (
    <div className="flex flex-col divide-y divide-border">
      <SettingsRow
        label={t(($) => $.settings.mpvPath.label)}
        description={t(($) => $.settings.mpvPath.hint)}
      >
        <div className="flex items-center gap-2 w-80">
          <Input
            data-testid="mpv-path"
            value={mpvPath}
            placeholder={t(($) => $.settings.mpvPath.placeholder)}
            onChange={(event) => setMpvPath(event.target.value)}
            onBlur={() => {
              void save(mpvPath, argsText)
            }}
          />
          <Button
            type="button"
            variant="secondary"
            data-testid="mpv-path-browse"
            className="px-2.5 py-1 text-xs shrink-0"
            onClick={() => {
              void handleBrowse()
            }}
          >
            {t(($) => $.settings.mpvPath.browse)}
          </Button>
        </div>
      </SettingsRow>

      <SettingsRow
        label={t(($) => $.settings.mpvArgs.label)}
        description={t(($) => $.settings.mpvArgs.hint)}
      >
        <Input
          as="textarea"
          data-testid="mpv-args"
          value={argsText}
          placeholder={t(($) => $.settings.mpvArgs.placeholder)}
          className="w-80 min-h-20"
          onChange={(event) => setArgsText(event.target.value)}
          onBlur={() => {
            void save(mpvPath, argsText)
          }}
        />
      </SettingsRow>
    </div>
  )
}

export default PlaybackSection
