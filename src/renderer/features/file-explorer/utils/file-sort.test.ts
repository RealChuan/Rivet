import { describe, expect, it } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { FOLDER_ORDER, SORT_FIELD, SORT_ORDER } from '@shared/constants/index.js'
import { fileOf } from '../test-utils/fixtures.js'
import { resolveSortField, sortFiles, type FileSortOptions } from './file-sort.js'

const baseOptions: FileSortOptions = {
  sortBy: SORT_FIELD.NAME,
  sortOrder: SORT_ORDER.ASC,
  folderOrder: FOLDER_ORDER.ALWAYS_FIRST,
}

const mockFiles: FileInfo[] = [
  fileOf({
    name: 'b-file.txt',
    size: 200,
    modifyTime: 2000,
    permissions: 'rw-r--r--',
    owner: 'user1',
  }),
  fileOf({
    name: 'a-dir',
    type: 'directory',
    modifyTime: 1000,
    permissions: 'rwxr-xr-x',
    owner: 'user2',
  }),
  fileOf({
    name: 'c-file.txt',
    size: 100,
    modifyTime: 3000,
    permissions: 'rw-------',
    owner: 'user1',
  }),
]

const names = (files: FileInfo[]) => files.map((file) => file.name)

describe('sortFiles', () => {
  it('按名称升序并默认文件夹在前', () => {
    expect(names(sortFiles(mockFiles, baseOptions))).toEqual(['a-dir', 'b-file.txt', 'c-file.txt'])
  })

  it('三种文件夹位置：跟随排序、永远最前、混在一起', () => {
    const files = [
      fileOf({ name: 'a.txt' }),
      fileOf({ name: 'z-dir', type: 'directory' }),
      fileOf({ name: 'b.txt' }),
    ]

    expect(names(sortFiles(files, { ...baseOptions, folderOrder: FOLDER_ORDER.FOLLOW }))).toEqual([
      'z-dir',
      'a.txt',
      'b.txt',
    ])
    expect(
      names(
        sortFiles(files, {
          ...baseOptions,
          folderOrder: FOLDER_ORDER.FOLLOW,
          sortOrder: SORT_ORDER.DESC,
        }),
      ),
    ).toEqual(['b.txt', 'a.txt', 'z-dir'])

    expect(
      names(
        sortFiles(files, {
          ...baseOptions,
          folderOrder: FOLDER_ORDER.ALWAYS_FIRST,
          sortOrder: SORT_ORDER.DESC,
        }),
      ),
    ).toEqual(['z-dir', 'b.txt', 'a.txt'])

    expect(names(sortFiles(files, { ...baseOptions, folderOrder: FOLDER_ORDER.MIXED }))).toEqual([
      'a.txt',
      'b.txt',
      'z-dir',
    ])
    expect(
      names(
        sortFiles(files, {
          ...baseOptions,
          folderOrder: FOLDER_ORDER.MIXED,
          sortOrder: SORT_ORDER.DESC,
        }),
      ),
    ).toEqual(['z-dir', 'b.txt', 'a.txt'])
  })

  it('永远在最前面时降序不把文件夹排到末尾', () => {
    expect(names(sortFiles(mockFiles, { ...baseOptions, sortOrder: SORT_ORDER.DESC }))).toEqual([
      'a-dir',
      'c-file.txt',
      'b-file.txt',
    ])
  })

  it('按大小升序与降序', () => {
    expect(names(sortFiles(mockFiles, { ...baseOptions, sortBy: SORT_FIELD.SIZE }))).toEqual([
      'a-dir',
      'c-file.txt',
      'b-file.txt',
    ])
    expect(
      names(
        sortFiles(mockFiles, {
          ...baseOptions,
          sortBy: SORT_FIELD.SIZE,
          sortOrder: SORT_ORDER.DESC,
        }),
      ),
    ).toEqual(['a-dir', 'b-file.txt', 'c-file.txt'])
  })

  it('按修改时间、权限与所有者排序', () => {
    expect(names(sortFiles(mockFiles, { ...baseOptions, sortBy: SORT_FIELD.MODIFY_TIME }))).toEqual(
      ['a-dir', 'b-file.txt', 'c-file.txt'],
    )
    expect(names(sortFiles(mockFiles, { ...baseOptions, sortBy: SORT_FIELD.PERMISSIONS }))).toEqual(
      ['a-dir', 'c-file.txt', 'b-file.txt'],
    )
    expect(names(sortFiles(mockFiles, { ...baseOptions, sortBy: SORT_FIELD.OWNER }))).toEqual([
      'a-dir',
      'b-file.txt',
      'c-file.txt',
    ])
  })

  it('按类型排序并尊重文件夹优先', () => {
    const files: FileInfo[] = [
      fileOf({ name: 'mystery.unknownext' }),
      fileOf({ name: 'bundle.zip' }),
      fileOf({ name: 'photo.png' }),
      fileOf({ name: 'a-dir', type: 'directory' }),
    ]

    expect(names(sortFiles(files, { ...baseOptions, sortBy: SORT_FIELD.KIND }))).toEqual([
      'a-dir',
      'photo.png',
      'bundle.zip',
      'mystery.unknownext',
    ])
    expect(
      names(
        sortFiles(files, {
          ...baseOptions,
          sortBy: SORT_FIELD.KIND,
          folderOrder: FOLDER_ORDER.MIXED,
        }),
      ),
    ).toEqual(['a-dir', 'photo.png', 'bundle.zip', 'mystery.unknownext'])
  })

  it('不修改输入数组，空输入返回空数组', () => {
    const input = [...mockFiles]
    const result = sortFiles(input, baseOptions)
    expect(result).not.toBe(input)
    expect(names(input)).toEqual(['b-file.txt', 'a-dir', 'c-file.txt'])
    expect(sortFiles([], baseOptions)).toEqual([])
  })
})

describe('resolveSortField', () => {
  it('非 SFTP 不支持权限与所有者字段，回退到名称', () => {
    expect(resolveSortField(SORT_FIELD.PERMISSIONS, false)).toBe(SORT_FIELD.NAME)
    expect(resolveSortField(SORT_FIELD.OWNER, false)).toBe(SORT_FIELD.NAME)
    expect(resolveSortField(SORT_FIELD.SIZE, false)).toBe(SORT_FIELD.SIZE)
  })

  it('SFTP 保留全部排序字段', () => {
    expect(resolveSortField(SORT_FIELD.PERMISSIONS, true)).toBe(SORT_FIELD.PERMISSIONS)
    expect(resolveSortField(SORT_FIELD.OWNER, true)).toBe(SORT_FIELD.OWNER)
  })
})
