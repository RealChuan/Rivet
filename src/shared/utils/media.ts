import type { PlayableMediaKind } from '../constants/file-kind.js'
import type { FileInfo } from '../types/index.js'
import { FILE_TYPE } from '../constants/ui.js'
import { fileFormatOf, fileFormatOfExtension } from './file-kind.js'

export function playableMediaKindOfExtension(extension: string): PlayableMediaKind | undefined {
  return fileFormatOfExtension(extension)?.playableMedia
}

export function playableMediaKindOf(name: string): PlayableMediaKind | undefined {
  return fileFormatOf(name)?.playableMedia
}

export function isPlayableMediaName(name: string): boolean {
  return playableMediaKindOf(name) !== undefined
}

export function isPlayableMediaFile(file: Pick<FileInfo, 'name' | 'type'>): boolean {
  return file.type === FILE_TYPE.FILE && isPlayableMediaName(file.name)
}
