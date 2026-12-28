import type { FileInfo } from '../types/index.js'
import {
  FILE_NAME_KIND,
  FILE_FORMAT_REGISTRY,
  type FileFormatSpec,
} from '../constants/file-format.js'
import { FILE_KIND, type FileFormatKind, type FileKind } from '../constants/file-kind.js'
import { FILE_TYPE } from '../constants/ui.js'
import { fileExtensionOf } from './path.js'

const FILE_KIND_VALUES = new Set<string>(Object.values(FILE_KIND))

export function isFileKind(value: string): value is FileKind {
  return FILE_KIND_VALUES.has(value)
}

export function fileFormatOfExtension(extension: string): FileFormatSpec | undefined {
  return FILE_FORMAT_REGISTRY[extension.toLowerCase()]
}

export function fileFormatOf(name: string): FileFormatSpec | undefined {
  const extension = fileExtensionOf(name)
  return extension === undefined || extension.length === 0
    ? undefined
    : fileFormatOfExtension(extension)
}

/** 按文件名推导文件分类；目录应与 `fileKindOf` 一起判断。 */
export function fileKindOfName(name: string): FileFormatKind {
  const nameKind = FILE_NAME_KIND[name.toLowerCase()]
  if (nameKind) return nameKind
  return fileFormatOf(name)?.kind ?? FILE_KIND.OTHER
}

/** 文件条目的语义分类：目录命中 DIRECTORY，其余按名称/扩展名推导，未知归入 OTHER。 */
export function fileKindOf(file: Pick<FileInfo, 'name' | 'type'>): FileKind {
  if (file.type === FILE_TYPE.DIRECTORY) return FILE_KIND.DIRECTORY
  return fileKindOfName(file.name)
}
