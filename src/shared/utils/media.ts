import type { FileInfo } from '../types/index.js'
import { PLAYABLE_AUDIO_EXTENSIONS, PLAYABLE_VIDEO_EXTENSIONS } from '../constants/media.js'
import { FILE_TYPE } from '../constants/ui.js'
import { fileExtensionOf } from './path.js'

export type PlayableMediaKind = 'audio' | 'video'

const AUDIO_EXTENSION_SET = new Set(PLAYABLE_AUDIO_EXTENSIONS)
const VIDEO_EXTENSION_SET = new Set(PLAYABLE_VIDEO_EXTENSIONS)

export function playableMediaKindOfExtension(extension: string): PlayableMediaKind | undefined {
  const normalized = extension.toLowerCase()
  if (AUDIO_EXTENSION_SET.has(normalized)) return 'audio'
  if (VIDEO_EXTENSION_SET.has(normalized)) return 'video'
  return undefined
}

export function playableMediaKindOf(name: string): PlayableMediaKind | undefined {
  const extension = fileExtensionOf(name)
  return extension === undefined ? undefined : playableMediaKindOfExtension(extension)
}

export function isPlayableMediaName(name: string): boolean {
  return playableMediaKindOf(name) !== undefined
}

export function isPlayableMediaFile(file: Pick<FileInfo, 'name' | 'type'>): boolean {
  return file.type === FILE_TYPE.FILE && isPlayableMediaName(file.name)
}
