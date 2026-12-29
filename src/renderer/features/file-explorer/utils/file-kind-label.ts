import type { TFunction } from 'i18next'
import { FILE_KIND, type FileKind } from '@shared/constants/file-kind.js'

type FileKindLabelSelector = (t: TFunction) => string

/** FileKind → 本地化文案的唯一映射；新增 kind 时由 `Record<FileKind, ...>` 在编译期强制补齐。 */
const FILE_KIND_LABEL_SELECTORS: Record<FileKind, FileKindLabelSelector> = {
  [FILE_KIND.DIRECTORY]: (t) => t(($) => $.fileKind.directory),
  [FILE_KIND.IMAGE]: (t) => t(($) => $.fileKind.image),
  [FILE_KIND.VIDEO]: (t) => t(($) => $.fileKind.video),
  [FILE_KIND.AUDIO]: (t) => t(($) => $.fileKind.audio),
  [FILE_KIND.SUBTITLE]: (t) => t(($) => $.fileKind.subtitle),
  [FILE_KIND.DOCUMENT]: (t) => t(($) => $.fileKind.document),
  [FILE_KIND.SPREADSHEET]: (t) => t(($) => $.fileKind.spreadsheet),
  [FILE_KIND.PRESENTATION]: (t) => t(($) => $.fileKind.presentation),
  [FILE_KIND.PDF]: (t) => t(($) => $.fileKind.pdf),
  [FILE_KIND.CODE]: (t) => t(($) => $.fileKind.code),
  [FILE_KIND.ARCHIVE]: (t) => t(($) => $.fileKind.archive),
  [FILE_KIND.EXECUTABLE]: (t) => t(($) => $.fileKind.executable),
  [FILE_KIND.PACKAGE]: (t) => t(($) => $.fileKind.package),
  [FILE_KIND.DISK_IMAGE]: (t) => t(($) => $.fileKind.diskImage),
  [FILE_KIND.SHORTCUT]: (t) => t(($) => $.fileKind.shortcut),
  [FILE_KIND.FONT]: (t) => t(($) => $.fileKind.font),
  [FILE_KIND.OTHER]: (t) => t(($) => $.fileKind.other),
}

export function fileKindLabelOf(t: TFunction, kind: FileKind): string {
  return FILE_KIND_LABEL_SELECTORS[kind](t)
}
