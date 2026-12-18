/* eslint-disable @typescript-eslint/unbound-method -- vitest mock 需要直接引用方法 */
import { app, crashReporter } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  catch: vi.fn(),
}))

vi.mock('./logger.js', () => ({ logger: mockLogger }))

import {
  crashReportsDir,
  recordLastNativeCrash,
  startCrashReporter,
  writeCrashReport,
  writeErrorCrashReport,
} from './crash-reports.js'

let tempDir: string

function setAppPath(dir: string): void {
  vi.mocked(app.getPath).mockImplementation((target: string) =>
    target === 'userData' || target === 'crashDumps' ? dir : '/unused',
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rivet-crash-test-'))
  setAppPath(tempDir)
})

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true })
})

describe('crash-reports', () => {
  it('crashReportsDir 指向 userData/crash-reports', () => {
    expect(crashReportsDir()).toBe(path.join(tempDir, 'crash-reports'))
  })

  it('writeCrashReport 写入元数据 JSON；writeErrorCrashReport 附带 message 与 stack', () => {
    const file = writeCrashReport({ kind: 'render-process-gone', details: { reason: 'crashed' } })
    expect(file).not.toBeNull()
    const payload = JSON.parse(fs.readFileSync(file ?? '', 'utf8')) as Record<string, unknown>
    expect(payload).toMatchObject({
      kind: 'render-process-gone',
      appVersion: '0.0.1',
      details: { reason: 'crashed' },
    })

    const error = new Error('boom')
    const errorFile = writeErrorCrashReport('uncaught-exception', error, { extra: true })
    const errorPayload = JSON.parse(fs.readFileSync(errorFile ?? '', 'utf8')) as {
      details: Record<string, unknown>
      stack: string | null
    }
    expect(errorPayload.details).toMatchObject({ message: 'boom', extra: true })
    expect(errorPayload.stack).toContain('boom')
  })

  it('kind 中的非法字符被替换，写文件失败时返回 null', () => {
    const file = writeCrashReport({ kind: 'bad/kind name' })
    expect(file).not.toBeNull()
    expect(path.basename(file ?? '')).toContain('bad_kind_name')

    const blocked = path.join(tempDir, 'blocked')
    fs.writeFileSync(blocked, 'file')
    vi.mocked(app.getPath).mockReturnValue(path.join(blocked, 'child'))
    expect(writeCrashReport({ kind: 'x' })).toBeNull()
  })

  it('startCrashReporter 仅本地落盘，不上传服务器', () => {
    startCrashReporter()

    expect(crashReporter.start).toHaveBeenCalledWith(
      expect.objectContaining({ uploadToServer: false, productName: 'Rivet' }),
    )
    expect(mockLogger.info).toHaveBeenCalledWith(
      'Local crash reporter enabled',
      expect.objectContaining({ crashDumps: tempDir }),
    )
  })

  it('startCrashReporter 捕获启动异常并记录日志', () => {
    vi.mocked(crashReporter.start).mockImplementationOnce(() => {
      throw new Error('start failed')
    })

    startCrashReporter()

    expect(mockLogger.catch).toHaveBeenCalledWith(expect.any(Error), {
      action: 'start-local-crash-reporter',
    })
  })

  it('recordLastNativeCrash 复制最新 dump 并去重', () => {
    const dumpDir = path.join(tempDir, 'reports')
    fs.mkdirSync(dumpDir, { recursive: true })
    const dumpFile = path.join(dumpDir, 'abc123.dmp')
    fs.writeFileSync(dumpFile, 'dump')
    vi.mocked(crashReporter.getLastCrashReport).mockReturnValue({
      id: '',
      date: new Date('2026-01-02T03:04:05Z'),
    })

    const report = recordLastNativeCrash()

    expect(report).not.toBeNull()
    expect(fs.existsSync(path.join(crashReportsDir(), 'native-abc123.dmp'))).toBe(true)
    expect(recordLastNativeCrash()).toBeNull()
  })
})
