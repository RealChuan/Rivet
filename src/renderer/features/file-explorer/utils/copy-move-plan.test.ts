import { describe, expect, it } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { CONFLICT_ACTION, FILE_OPERATION, FILE_TYPE } from '@shared/constants/index.js'
import {
  detectCopyMoveConflicts,
  filterMoveCandidates,
  hasSelfContainedTarget,
  planCopyMoveItems,
} from './copy-move-plan.js'

const entry = (name: string, type: 'file' | 'directory' = 'file', path = `/${name}`): FileInfo => ({
  name,
  type,
  size: 100,
  modifyTime: 1000,
  permissions: 'rw-r--r--',
  owner: 'user',
  absolutePath: path,
  isHidden: false,
})

describe('hasSelfContainedTarget', () => {
  it('目录投放到自身或子目录时判定为自包含', () => {
    const dir = entry('photos', FILE_TYPE.DIRECTORY, '/photos')

    expect(hasSelfContainedTarget([dir], '/photos')).toBe(true)
    expect(hasSelfContainedTarget([dir], '/photos/2024')).toBe(true)
  })

  it('同名前缀的兄弟目录不算自包含', () => {
    const dir = entry('photos', FILE_TYPE.DIRECTORY, '/photos')

    expect(hasSelfContainedTarget([dir], '/photos-backup')).toBe(false)
  })

  it('文件不参与目录自包含判定', () => {
    const file = entry('notes.txt', FILE_TYPE.FILE, '/notes.txt')

    expect(hasSelfContainedTarget([file], '/notes.txt/inside')).toBe(false)
  })
})

describe('filterMoveCandidates', () => {
  const source = entry('a.txt', FILE_TYPE.FILE, '/src/a.txt')
  const inTarget = entry('b.txt', FILE_TYPE.FILE, '/target/b.txt')

  it('移动时过滤掉已位于目标目录的条目', () => {
    expect(filterMoveCandidates([source, inTarget], FILE_OPERATION.MOVE, '/target')).toEqual([
      source,
    ])
  })

  it('复制时保留全部条目', () => {
    expect(filterMoveCandidates([source, inTarget], FILE_OPERATION.COPY, '/target')).toEqual([
      source,
      inTarget,
    ])
  })
})

describe('detectCopyMoveConflicts', () => {
  it('目标目录存在同名条目时报告冲突', () => {
    const source = entry('a.txt', FILE_TYPE.FILE, '/src/a.txt')
    const existing = entry('a.txt', FILE_TYPE.FILE, '/target/a.txt')

    expect(detectCopyMoveConflicts([source], [existing], '/target')).toEqual([
      { sourceFile: source, targetFile: existing, targetExists: true },
    ])
  })

  it('复制到自身所在目录时不报告冲突（由计划阶段生成副本名）', () => {
    const source = entry('a.txt', FILE_TYPE.FILE, '/src/a.txt')

    expect(detectCopyMoveConflicts([source], [source], '/src')).toEqual([])
  })
})

describe('planCopyMoveItems', () => {
  const source = entry('a.txt', FILE_TYPE.FILE, '/src/a.txt')

  it('无冲突时使用目标目录下的原文件名', () => {
    expect(
      planCopyMoveItems({
        files: [source],
        targetDirPath: '/target',
        existingNames: new Set(),
        resolutions: new Map(),
      }),
    ).toEqual([{ file: source, targetPath: '/target/a.txt' }])
  })

  it('复制回原目录时生成唯一副本名', () => {
    const items = planCopyMoveItems({
      files: [source],
      targetDirPath: '/src',
      existingNames: new Set(['a.txt']),
      resolutions: new Map(),
    })

    expect(items).toHaveLength(1)
    expect(items[0]?.targetPath).toMatch(/^\/src\/a_\d{8}_\d{6}_\d{3}\.txt$/)
  })

  it('skip 策略跳过条目', () => {
    expect(
      planCopyMoveItems({
        files: [source],
        targetDirPath: '/target',
        existingNames: new Set(['a.txt']),
        resolutions: new Map([[source.absolutePath, { strategy: CONFLICT_ACTION.SKIP }]]),
      }),
    ).toEqual([])
  })

  it('keepBoth 策略生成唯一副本名', () => {
    const items = planCopyMoveItems({
      files: [source],
      targetDirPath: '/target',
      existingNames: new Set(['a.txt']),
      resolutions: new Map([[source.absolutePath, { strategy: CONFLICT_ACTION.KEEP_BOTH }]]),
    })

    expect(items[0]?.targetPath).toMatch(/^\/target\/a_\d{8}_\d{6}_\d{3}\.txt$/)
  })

  it('目标已存在且无决议时也生成唯一名', () => {
    const items = planCopyMoveItems({
      files: [source],
      targetDirPath: '/target',
      existingNames: new Set(['a.txt']),
      resolutions: new Map(),
    })

    expect(items[0]?.targetPath).toMatch(/^\/target\/a_\d{8}_\d{6}_\d{3}\.txt$/)
  })
})
