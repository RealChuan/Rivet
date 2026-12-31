import type { FileInfo } from '@shared/types/index.js'

export const fileOf = (overrides: Partial<FileInfo> & Pick<FileInfo, 'name'>): FileInfo => ({
  type: 'file',
  size: 0,
  modifyTime: 0,
  absolutePath: `/${overrides.name}`,
  isHidden: false,
  ...overrides,
})
