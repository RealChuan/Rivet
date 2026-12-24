/** 可由外部 mpv 播放的音频扩展名（小写，无前导点）。 */
export const PLAYABLE_AUDIO_EXTENSIONS: readonly string[] = [
  'aac',
  'ac3',
  'aiff',
  'alac',
  'ape',
  'dts',
  'flac',
  'm4a',
  'm4b',
  'mka',
  'mp3',
  'ogg',
  'opus',
  'wav',
  'wma',
]

/** 可由外部 mpv 播放的视频扩展名（小写，无前导点）。 */
export const PLAYABLE_VIDEO_EXTENSIONS: readonly string[] = [
  '3gp',
  'avi',
  'flv',
  'm2ts',
  'm4v',
  'mkv',
  'mov',
  'mp4',
  'mpeg',
  'mpg',
  'mts',
  'ogv',
  'rm',
  'rmvb',
  'ts',
  'vob',
  'webm',
  'wmv',
]

/** 全部可播放的音频/视频扩展名。 */
export const PLAYABLE_MEDIA_EXTENSIONS: readonly string[] = [
  ...PLAYABLE_AUDIO_EXTENSIONS,
  ...PLAYABLE_VIDEO_EXTENSIONS,
]
