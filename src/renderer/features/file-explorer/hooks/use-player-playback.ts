import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlayerSettings } from '@shared/types/index.js'
import { STORE_KEY, TOAST_TYPE, type PlayerId, type ProtocolType } from '@shared/constants/index.js'
import { configuredPlayerIds } from '@shared/utils/index.js'
import { clipboardApi } from '../../../api/clipboard.js'
import { configApi } from '../../../api/config.js'
import { getPlatform } from '../../../api/env.js'
import { playerApi } from '../../../api/player.js'
import { resolveErrorMessage } from '../../../i18n/error-message.js'
import { useUiStore } from '../../../stores/index.js'

export interface PlayerPlayback {
  configuredPlayers: readonly PlayerId[]
  refreshConfiguredPlayers: () => Promise<void>
  play: (paths: readonly string[], startPath: string) => Promise<void>
  playWithPlayer: (playerId: PlayerId, paths: readonly string[], startPath: string) => Promise<void>
  copyAddress: (path: string) => Promise<void>
}

export function usePlayerPlayback(
  sessionId: string,
  protocol: ProtocolType | undefined,
): PlayerPlayback {
  const { t } = useTranslation()
  const addToast = useUiStore((state) => state.addToast)
  const [configuredPlayers, setConfiguredPlayers] = useState<readonly PlayerId[]>([])

  const refreshConfiguredPlayers = useCallback(async (): Promise<void> => {
    try {
      const settings = await configApi.get<PlayerSettings>(STORE_KEY.PLAYER)
      setConfiguredPlayers(configuredPlayerIds(settings, getPlatform(), protocol))
    } catch {
      setConfiguredPlayers([])
    }
  }, [protocol])

  const playWithPlayer = useCallback(
    async (playerId: PlayerId, paths: readonly string[], startPath: string): Promise<void> => {
      try {
        await playerApi.play(playerId, sessionId, paths, startPath)
      } catch (error) {
        addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
      }
    },
    [addToast, sessionId, t],
  )

  const play = useCallback(
    async (paths: readonly string[], startPath: string): Promise<void> => {
      try {
        const settings = await configApi.get<PlayerSettings>(STORE_KEY.PLAYER)
        const platformConfigured = configuredPlayerIds(settings, getPlatform())
        const ids = configuredPlayerIds(settings, getPlatform(), protocol)
        setConfiguredPlayers(ids)
        const playerId = ids[0]
        if (playerId === undefined) {
          const message =
            platformConfigured.length > 0
              ? t(($) => $.errors.PLAYER_PROTOCOL_UNSUPPORTED)
              : t(($) => $.errors.PLAYER_NOT_CONFIGURED)
          addToast({ type: TOAST_TYPE.ERROR, message })
          return
        }
        await playWithPlayer(playerId, paths, startPath)
      } catch (error) {
        addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
      }
    },
    [addToast, playWithPlayer, protocol, t],
  )

  const copyAddress = useCallback(
    async (path: string): Promise<void> => {
      try {
        const address = await playerApi.getPlayAddress(sessionId, path)
        await clipboardApi.writeText(address)
        addToast({
          type: TOAST_TYPE.SUCCESS,
          message: t(($) => $.toast.copyPlayAddressSuccess),
        })
      } catch (error) {
        addToast({ type: TOAST_TYPE.ERROR, message: resolveErrorMessage(t, error) })
      }
    },
    [addToast, sessionId, t],
  )

  return {
    configuredPlayers,
    refreshConfiguredPlayers,
    play,
    playWithPlayer,
    copyAddress,
  }
}
