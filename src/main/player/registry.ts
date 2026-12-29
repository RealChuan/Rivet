import type { PlayerId } from '@shared/constants/index.js'
import type { ExternalPlayerBackend } from './types.js'
import { mpvBackend } from './backends/mpv.js'
import { potplayerBackend } from './backends/potplayer.js'
import { vlcBackend } from './backends/vlc.js'

const BACKENDS: Record<PlayerId, ExternalPlayerBackend> = {
  mpv: mpvBackend,
  vlc: vlcBackend,
  potplayer: potplayerBackend,
}

export function getPlayerBackend(playerId: PlayerId): ExternalPlayerBackend {
  return BACKENDS[playerId]
}
