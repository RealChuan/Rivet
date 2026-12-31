import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

describe('log file rotation', () => {
  it('文件名包含应用名、主机名、进程 ID 与日期', async () => {
    const { buildLogFileName } = await import('./logger.js')

    const name = buildLogFileName(new Date(2026, 9, 30))

    expect(name).toMatch(new RegExp(`^Rivet_.+_${process.pid}_2026-10-30\\.log$`))
  })

  it('只清理自己命名模式内的过期文件', async () => {
    const { buildLogFileName, cleanupExpiredLogs } = await import('./logger.js')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rivet-log-'))
    const prefix = buildLogFileName(new Date(2026, 9, 30)).replace(/_2026-10-30\.log$/, '')
    const oldPrefix = prefix.replace(/_\d+$/, '_12345')

    const shouldDelete = [`${oldPrefix}_2026-09-01.log`, `${oldPrefix}_2026-09-01_09-00-00-000.log`]
    const shouldKeep = [
      `${oldPrefix}_2026-10-29.log`,
      `other_2026-09-01.log`,
      `RivetX_${os.hostname()}_1_2026-09-01.log`,
    ]

    try {
      for (const name of [...shouldDelete, ...shouldKeep]) {
        fs.writeFileSync(path.join(dir, name), 'log')
      }

      cleanupExpiredLogs({ dir, now: new Date(2026, 9, 30), retentionDays: 14 })

      for (const name of shouldDelete) {
        expect(fs.existsSync(path.join(dir, name))).toBe(false)
      }
      for (const name of shouldKeep) {
        expect(fs.existsSync(path.join(dir, name))).toBe(true)
      }
    } finally {
      fs.rmSync(dir, { force: true, recursive: true })
    }
  })
})
