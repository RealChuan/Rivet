import type { PlayerSettings } from '@shared/types/index.js'
import { PLAYER_DEFINITIONS, type PlayerId } from '@shared/constants/index.js'

export function isPlayerSupportedOnPlatform(playerId: PlayerId, platform: string): boolean {
  const definition = PLAYER_DEFINITIONS.find((entry) => entry.id === playerId)
  return definition?.platforms.includes(platform) === true
}

/** 当前平台适用且已配置路径的播放器，顺序与 PLAYER_DEFINITIONS 一致。 */
export function configuredPlayerIds(
  settings: PlayerSettings | null | undefined,
  platform: string,
): PlayerId[] {
  if (settings === null || settings === undefined) return []
  const ids: PlayerId[] = []
  for (const definition of PLAYER_DEFINITIONS) {
    if (!definition.platforms.includes(platform)) continue
    const config = settings[definition.id]
    if (config.path.trim().length > 0) ids.push(definition.id)
  }
  return ids
}
