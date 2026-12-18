import path from 'node:path'
import { ERROR_CODE } from '@shared/constants/index.js'
import { ProviderError } from '../providers/errors.js'

const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

/**
 * 远端条目名落到本地前必须满足单段文件名的约束：
 * 不能含路径分隔符、`..`、控制字符，Windows 下还要拒绝非法字符、保留设备名与尾随点/空格。
 * 返回原名称，便于在调用点链式使用。
 */
export function assertSafeLocalFileName(
  name: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const reject = (reason: string): never => {
    throw new ProviderError(ERROR_CODE.PATH_ERROR, `unsafe local file name (${reason})`)
  }

  if (name.length === 0) reject('empty')
  if (name === '.' || name === '..') reject('dot segment')
  if (name.includes('/') || name.includes('\\')) reject('path separator')
  if (name.includes('\0')) reject('nul byte')
  for (const char of name) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) reject('control character')
  }

  if (platform === 'win32') {
    if (/[<>:"|?*]/.test(name)) reject('windows illegal character')
    if (/[. ]$/.test(name)) reject('windows trailing dot or space')
    if (WINDOWS_RESERVED_NAME.test(name)) reject('windows reserved name')
  }

  return name
}

/** `target` 必须严格位于 `dir` 内（不包含 `dir` 自身）。 */
export function isPathInsideDirectory(dir: string, target: string): boolean {
  const relative = path.relative(path.resolve(dir), path.resolve(target))
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}
