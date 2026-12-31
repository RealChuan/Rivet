import { describe, expect, it } from 'vitest'
import { FILE_TYPE } from '@shared/constants/index.js'
import { directoryEntryOf } from './directory-entry.js'

describe('directoryEntryOf', () => {
  it('根目录名保持为 /', () => {
    expect(directoryEntryOf('/')).toEqual({
      name: '/',
      type: FILE_TYPE.DIRECTORY,
      size: 0,
      modifyTime: 0,
      permissions: '',
      owner: '',
      absolutePath: '/',
      isHidden: false,
    })
  })

  it('普通路径取最后一段作为名称', () => {
    expect(directoryEntryOf('/home/user')).toMatchObject({
      name: 'user',
      type: FILE_TYPE.DIRECTORY,
      absolutePath: '/home/user',
    })
  })
})
