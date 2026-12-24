import { describe, expect, it } from 'vitest'
import { PLAYABLE_MEDIA_EXTENSIONS } from '../constants/media.js'
import { FILE_TYPE } from '../constants/ui.js'
import {
  isPlayableMediaFile,
  isPlayableMediaName,
  playableMediaKindOf,
  playableMediaKindOfExtension,
} from './media.js'

describe('media utils', () => {
  it('matches playable media extensions case-insensitively', () => {
    expect(isPlayableMediaName('movie.MKV')).toBe(true)
    expect(isPlayableMediaName('song.flac')).toBe(true)
    expect(isPlayableMediaName('clip.MP4')).toBe(true)
    expect(isPlayableMediaName('archive.zip')).toBe(false)
    expect(isPlayableMediaName('README')).toBe(false)
    expect(isPlayableMediaName('.mp4')).toBe(false)
    expect(isPlayableMediaName('name.')).toBe(false)
  })

  it('only treats regular files with playable extensions as playable', () => {
    expect(isPlayableMediaFile({ name: 'movie.MKV', type: FILE_TYPE.FILE })).toBe(true)
    expect(isPlayableMediaFile({ name: 'song.flac', type: FILE_TYPE.FILE })).toBe(true)
    expect(isPlayableMediaFile({ name: 'dir.mp4', type: FILE_TYPE.DIRECTORY })).toBe(false)
    expect(isPlayableMediaFile({ name: 'archive.zip', type: FILE_TYPE.FILE })).toBe(false)
    expect(isPlayableMediaFile({ name: 'README', type: FILE_TYPE.FILE })).toBe(false)
  })

  it('classifies audio and video media kinds', () => {
    expect(playableMediaKindOf('movie.MKV')).toBe('video')
    expect(playableMediaKindOf('song.flac')).toBe('audio')
    expect(playableMediaKindOf('archive.zip')).toBeUndefined()
    expect(playableMediaKindOfExtension('AC3')).toBe('audio')
    expect(playableMediaKindOfExtension('m2ts')).toBe('video')
  })

  it('exposes audio and video extensions', () => {
    expect(PLAYABLE_MEDIA_EXTENSIONS).toContain('mp4')
    expect(PLAYABLE_MEDIA_EXTENSIONS).toContain('mp3')
    expect(PLAYABLE_MEDIA_EXTENSIONS).toContain('flac')
    expect(PLAYABLE_MEDIA_EXTENSIONS).toContain('mkv')
  })
})
