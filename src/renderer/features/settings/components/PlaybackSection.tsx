import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlayerSettings } from '@shared/types/index.js'
import {
  PLAYER_DEFINITIONS,
  PLAYER_IDS,
  STORE_KEY,
  TOAST_TYPE,
  type PlayerId,
} from '@shared/constants/index.js'
import { configApi } from '../../../api/config.js'
import { dialogApi } from '../../../api/dialog.js'
import { getPlatform } from '../../../api/env.js'
import { Button, Input, Select } from '../../../components/ui/index.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'
import SettingsRow from './SettingsRow.js'

interface PlayerDraft {
  path: string
  argsText: string
}

type PlayerDrafts = Record<PlayerId, PlayerDraft>

function emptyDrafts(): PlayerDrafts {
  return {
    mpv: { path: '', argsText: '' },
    vlc: { path: '', argsText: '' },
  }
}

function settingsFromDrafts(drafts: PlayerDrafts): PlayerSettings {
  const toConfig = (draft: PlayerDraft) => ({
    path: draft.path.trim(),
    args: draft.argsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  })
  return {
    mpv: toConfig(drafts.mpv),
    vlc: toConfig(drafts.vlc),
  }
}

function draftsFromSettings(settings: PlayerSettings): PlayerDrafts {
  return {
    mpv: { path: settings.mpv.path, argsText: settings.mpv.args.join('\n') },
    vlc: { path: settings.vlc.path, argsText: settings.vlc.args.join('\n') },
  }
}

function isPlayerSettings(value: unknown): value is PlayerSettings {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return PLAYER_IDS.every((id) => {
    const entry = record[id]
    if (typeof entry !== 'object' || entry === null) return false
    const config = entry as Record<string, unknown>
    return (
      typeof config.path === 'string' &&
      Array.isArray(config.args) &&
      config.args.every((arg) => typeof arg === 'string')
    )
  })
}

export const PlaybackSection = () => {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)
  const [drafts, setDrafts] = useState<PlayerDrafts>(emptyDrafts)
  const [activePlayerId, setActivePlayerId] = useState<PlayerId>('mpv')

  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<void> => {
      try {
        const loaded: unknown = await configApi.get<PlayerSettings>(STORE_KEY.PLAYER)
        if (cancelled || !isPlayerSettings(loaded)) return
        setDrafts(draftsFromSettings(loaded))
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

  const save = async (nextDrafts: PlayerDrafts): Promise<void> => {
    const payload = settingsFromDrafts(nextDrafts)
    try {
      await configApi.set(STORE_KEY.PLAYER, payload)
      setDrafts(draftsFromSettings(payload))
    } catch (error) {
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
    }
  }

  const updateDraft = (id: PlayerId, patch: Partial<PlayerDraft>): PlayerDrafts => {
    const next: PlayerDrafts = {
      ...drafts,
      [id]: { ...drafts[id], ...patch },
    }
    setDrafts(next)
    return next
  }

  const handleBrowse = async (id: PlayerId): Promise<void> => {
    try {
      const result = await dialogApi.showOpenDialog({ properties: ['openFile'] })
      if (!result || result.canceled) return
      const selected = result.filePaths[0]
      if (selected === undefined) return
      const next = updateDraft(id, { path: selected })
      await save(next)
    } catch (error) {
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
    }
  }

  const platform = getPlatform()
  const players = PLAYER_DEFINITIONS.filter((definition) => definition.platforms.includes(platform))
  const activeDefinition =
    players.find((definition) => definition.id === activePlayerId) ?? players[0]
  if (activeDefinition === undefined) return null

  const draft = drafts[activeDefinition.id]
  const playerOptions = players.map((definition) => ({
    value: definition.id,
    label: definition.displayName,
  }))

  return (
    <div className="flex flex-col gap-3">
      <Select
        value={activeDefinition.id}
        onChange={(value) => {
          const next = players.find((definition) => definition.id === value)
          if (next !== undefined) setActivePlayerId(next.id)
        }}
        options={playerOptions}
        testId="player-select"
        ariaLabel={t(($) => $.settings.playback)}
        className="w-48"
      />

      <div className="flex flex-col divide-y divide-border">
        <SettingsRow
          label={t(($) => $.settings.playerPath.label, { player: activeDefinition.displayName })}
          description={t(($) => $.settings.playerPath.hint, {
            player: activeDefinition.displayName,
          })}
        >
          <div className="flex items-center gap-2 w-80">
            <Input
              data-testid={`${activeDefinition.id}-path`}
              value={draft.path}
              placeholder={t(($) => $.settings.playerPath.placeholder, {
                player: activeDefinition.displayName,
              })}
              onChange={(event) => {
                updateDraft(activeDefinition.id, { path: event.target.value })
              }}
              onBlur={() => {
                void save(drafts)
              }}
            />
            <Button
              type="button"
              variant="secondary"
              data-testid={`${activeDefinition.id}-path-browse`}
              className="px-2.5 py-1 text-xs shrink-0"
              onClick={() => {
                void handleBrowse(activeDefinition.id)
              }}
            >
              {t(($) => $.settings.playerPath.browse, { player: activeDefinition.displayName })}
            </Button>
          </div>
        </SettingsRow>

        <SettingsRow
          label={t(($) => $.settings.playerArgs.label, { player: activeDefinition.displayName })}
          description={t(($) => $.settings.playerArgs.hint, {
            player: activeDefinition.displayName,
          })}
        >
          <Input
            as="textarea"
            data-testid={`${activeDefinition.id}-args`}
            value={draft.argsText}
            placeholder={activeDefinition.argsPlaceholder}
            className="w-80 min-h-20"
            onChange={(event) => {
              updateDraft(activeDefinition.id, { argsText: event.target.value })
            }}
            onBlur={() => {
              void save(drafts)
            }}
          />
        </SettingsRow>
      </div>
    </div>
  )
}

export default PlaybackSection
