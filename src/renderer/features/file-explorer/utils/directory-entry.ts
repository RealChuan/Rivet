import type { FileInfo } from '@shared/types/index.js'
import { FILE_TYPE, ROOT_PATH } from '@shared/constants/index.js'
import { pathBasename } from '@shared/utils/index.js'

/** 由路径构造目录型条目，用于目标目录等只关心路径与名称的场景。 */
export function directoryEntryOf(path: string): FileInfo {
  return {
    name: path === ROOT_PATH ? ROOT_PATH : pathBasename(path),
    type: FILE_TYPE.DIRECTORY,
    size: 0,
    modifyTime: 0,
    permissions: '',
    owner: '',
    absolutePath: path,
    isHidden: false,
  }
}
