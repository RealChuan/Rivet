/**
 * 文件语义分类：驱动图标、类型列、类型筛选与类型排序。
 * 与 `FILE_TYPE`（协议层 file/directory）区分；目录也作为这里的一种 kind。
 */
export const FILE_KIND = {
  DIRECTORY: 'directory',
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio',
  SUBTITLE: 'subtitle',
  DOCUMENT: 'document',
  SPREADSHEET: 'spreadsheet',
  PRESENTATION: 'presentation',
  PDF: 'pdf',
  CODE: 'code',
  ARCHIVE: 'archive',
  EXECUTABLE: 'executable',
  PACKAGE: 'package',
  DISK_IMAGE: 'diskImage',
  SHORTCUT: 'shortcut',
  FONT: 'font',
  OTHER: 'other',
} as const

export type FileKind = (typeof FILE_KIND)[keyof typeof FILE_KIND]

/** 文件的语义分类（不含目录），用于格式注册表与分类函数。 */
export type FileFormatKind = Exclude<FileKind, typeof FILE_KIND.DIRECTORY>

export type PlayableMediaKind = 'audio' | 'video'

/** 类型列排序与类型筛选下拉框的展示顺序；文件夹始终排在最前。 */
export const FILE_KIND_ORDER: readonly FileKind[] = [
  FILE_KIND.DIRECTORY,
  FILE_KIND.IMAGE,
  FILE_KIND.VIDEO,
  FILE_KIND.AUDIO,
  FILE_KIND.SUBTITLE,
  FILE_KIND.DOCUMENT,
  FILE_KIND.SPREADSHEET,
  FILE_KIND.PRESENTATION,
  FILE_KIND.PDF,
  FILE_KIND.CODE,
  FILE_KIND.ARCHIVE,
  FILE_KIND.EXECUTABLE,
  FILE_KIND.PACKAGE,
  FILE_KIND.DISK_IMAGE,
  FILE_KIND.SHORTCUT,
  FILE_KIND.FONT,
  FILE_KIND.OTHER,
]
