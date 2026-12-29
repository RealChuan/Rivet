import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlayerSettings } from '@shared/types/index.js'
import {
  PLAYER_DEFINITIONS,
  PLAYER_IDS,
  PROTOCOL,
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

interface PlayerDraft {
  path: string
  argsText: string
}

type PlayerDrafts = Record<PlayerId, PlayerDraft>

function emptyDrafts(): PlayerDrafts {
  return {
    mpv: { path: '', argsText: '' },
    vlc: { path: '', argsText: '' },
    potplayer: { path: '', argsText: '' },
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
    potplayer: toConfig(drafts.potplayer),
  }
}

function draftsFromSettings(settings: PlayerSettings): PlayerDrafts {
  return {
    mpv: { path: settings.mpv.path, argsText: settings.mpv.args.join('\n') },
    vlc: { path: settings.vlc.path, argsText: settings.vlc.args.join('\n') },
    potplayer: {
      path: settings.potplayer.path,
      argsText: settings.potplayer.args.join('\n'),
    },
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
  const draftsRef = useRef(drafts)
  const dirtyRef = useRef(false)

  useEffect(() => {
    return () => {
      if (!dirtyRef.current) return
      void configApi
        .set(STORE_KEY.PLAYER, settingsFromDrafts(draftsRef.current))
        .catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<void> => {
      try {
        const loaded: unknown = await configApi.get<PlayerSettings>(STORE_KEY.PLAYER)
        if (cancelled || !isPlayerSettings(loaded)) return
        const loadedDrafts = draftsFromSettings(loaded)
        draftsRef.current = loadedDrafts
        setDrafts(loadedDrafts)
        const currentPlatform = getPlatform()
        setActivePlayerId((current) => {
          if (loadedDrafts[current].path.trim().length > 0) return current
          const configured = PLAYER_DEFINITIONS.find(
            (definition) =>
              definition.platforms.includes(currentPlatform) &&
              loadedDrafts[definition.id].path.trim().length > 0,
          )
          return configured?.id ?? current
        })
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
      if (draftsRef.current !== nextDrafts) return
      const normalized = draftsFromSettings(payload)
      draftsRef.current = normalized
      dirtyRef.current = false
      setDrafts(normalized)
    } catch (error) {
      addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
    }
  }

  const updateDraft = (id: PlayerId, patch: Partial<PlayerDraft>): PlayerDrafts => {
    const next: PlayerDrafts = {
      ...drafts,
      [id]: { ...drafts[id], ...patch },
    }
    draftsRef.current = next
    dirtyRef.current = true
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
  const protocolLabels = activeDefinition.protocols
    .map((protocol) => {
      switch (protocol) {
        case PROTOCOL.SFTP:
          return t(($) => $.connectionDialog.protocolSftp)
        case PROTOCOL.SMB:
          return t(($) => $.connectionDialog.protocolSmb)
        case PROTOCOL.WEBDAV:
          return t(($) => $.connectionDialog.protocolWebdav)
        case PROTOCOL.S3:
          return t(($) => $.connectionDialog.protocolS3)
      }
    })
    .join(' / ')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Select
          value={activeDefinition.id}
          onChange={(value) => {
            const next = players.find((definition) => definition.id === value)
            if (next !== undefined) setActivePlayerId(next.id)
          }}
          options={playerOptions}
          testId="player-select"
          ariaLabel={t(($) => $.settings.playback)}
          className="w-44"
        />
        <p data-testid="player-protocols" className="text-xs/relaxed text-text-muted">
          {t(($) => $.settings.playerProtocols.hint, {
            protocols: protocolLabels,
          })}
        </p>
      </div>

      <div className="flex flex-col divide-y divide-border">
        <div className="flex flex-col gap-2 py-3">
          <label htmlFor={`${activeDefinition.id}-path-input`} className="text-xs text-text">
            {t(($) => $.settings.playerPath.label)}
          </label>
          <div className="flex items-center gap-2">
            <Input
              id={`${activeDefinition.id}-path-input`}
              data-testid={`${activeDefinition.id}-path`}
              className="flex-1 min-w-0"
              value={draft.path}
              placeholder={t(($) => $.settings.playerPath.placeholder)}
              onChange={(event) => {
                updateDraft(activeDefinition.id, { path: event.target.value })
              }}
              onBlur={() => {
                void save(draftsRef.current)
              }}
            />
            <Button
              type="button"
              variant="secondary"
              data-testid={`${activeDefinition.id}-path-browse`}
              className="px-3 py-2 text-xs shrink-0"
              onClick={() => {
                void handleBrowse(activeDefinition.id)
              }}
            >
              {t(($) => $.settings.playerPath.browse)}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <label htmlFor={`${activeDefinition.id}-args-input`} className="text-xs text-text">
              {t(($) => $.settings.playerArgs.label)}
            </label>
            <span className="text-xs/relaxed text-text-muted">
              {t(($) => $.settings.playerArgs.hint)}
            </span>
          </div>
          <Input
            as="textarea"
            id={`${activeDefinition.id}-args-input`}
            data-testid={`${activeDefinition.id}-args`}
            value={draft.argsText}
            placeholder={activeDefinition.argsPlaceholder}
            className="w-full min-h-20"
            onChange={(event) => {
              updateDraft(activeDefinition.id, { argsText: event.target.value })
            }}
            onBlur={() => {
              void save(draftsRef.current)
            }}
          />
        </div>
      </div>
    </div>
  )
}

export default PlaybackSection
