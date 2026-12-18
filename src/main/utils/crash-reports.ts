import { app, crashReporter } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { logger } from './logger.js'

const REPORT_DIR_NAME = 'crash-reports'

/** 本地崩溃记录目录：`userData/crash-reports`。 */
/**
 * 只启动本地崩溃记录：Electron 把原生崩溃写成 `.dmp`，并记录上次崩溃是否发生过。
 * 当前不运营 Sentry，不上传任何崩溃数据。
 */
export function startCrashReporter(): void {
  try {
    crashReporter.start({
      companyName: '',
      ignoreSystemCrashHandler: true,
      productName: app.getName(),
      // uploadToServer:false 时 Electron 只落盘；占位 URL 是 crashReporter 的必填项。
      submitURL: 'https://f.a.k/e',
      uploadToServer: false,
      compress: true,
    })

    const nativeReport = recordLastNativeCrash()
    if (nativeReport) {
      logger.warn('Previous native crash recorded', { file: nativeReport })
    }
    logger.info('Local crash reporter enabled', {
      crashDumps: app.getPath('crashDumps'),
      crashReports: crashReportsDir(),
    })
  } catch (error) {
    logger.catch(error, { action: 'start-local-crash-reporter' })
  }
}

export function crashReportsDir(): string {
  return path.join(app.getPath('userData'), REPORT_DIR_NAME)
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

function fileTimestamp(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}`
  return `${day}-${time}`
}

function safePart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '_')
}

export interface CrashReportInput {
  kind: string
  details?: Record<string, unknown>
  stack?: string
}

interface CrashReportPayload {
  timestamp: string
  kind: string
  appVersion: string
  electron: string
  chrome: string
  node: string
  platform: string
  arch: string
  pid: number
  details: Record<string, unknown>
  stack: string | null
  logDir: string
}

function buildPayload(input: CrashReportInput): CrashReportPayload {
  return {
    timestamp: new Date().toISOString(),
    kind: input.kind,
    appVersion: app.getVersion(),
    electron: process.versions.electron ?? 'unknown',
    chrome: process.versions.chrome ?? 'unknown',
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid,
    details: input.details ?? {},
    stack: input.stack ?? null,
    logDir: path.join(app.getPath('userData'), 'logs'),
  }
}

function writeJson(file: string, payload: CrashReportPayload): boolean {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8')
    return true
  } catch {
    // 崩溃路径上不能再抛错。
    return false
  }
}

/** 写一条本地崩溃记录；失败返回 null，不打断退出流程。 */
export function writeCrashReport(input: CrashReportInput): string | null {
  const file = path.join(
    crashReportsDir(),
    `crash-${fileTimestamp(new Date())}-${process.pid}-${safePart(input.kind)}.json`,
  )
  return writeJson(file, buildPayload(input)) ? file : null
}

/** 把 Error / rejection reason 统一成一条带栈的记录。 */
export function writeErrorCrashReport(
  kind: string,
  error: unknown,
  details: Record<string, unknown> = {},
): string | null {
  const stack = error instanceof Error ? error.stack : undefined
  return writeCrashReport({
    kind,
    details: {
      ...details,
      message: error instanceof Error ? error.message : String(error),
    },
    ...(stack !== undefined ? { stack } : {}),
  })
}

function listDumpFiles(): string[] {
  const root = app.getPath('crashDumps')
  const subDirs = process.platform === 'win32' ? ['reports'] : ['completed', 'pending', 'reports']
  const files: string[] = []
  for (const subDir of subDirs) {
    const dir = path.join(root, subDir)
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.dmp')) {
          files.push(path.join(dir, entry.name))
        }
      }
    } catch {
      // 目录不存在或不可读：没有 dump 时只记录元数据。
    }
  }
  return files
}

function newestDump(files: string[]): string | undefined {
  let newest: { file: string; mtimeMs: number } | undefined
  for (const file of files) {
    try {
      const mtimeMs = fs.statSync(file).mtimeMs
      if (newest === undefined || mtimeMs > newest.mtimeMs) {
        newest = { file, mtimeMs }
      }
    } catch {
      // 扫描后文件被删掉，跳过。
    }
  }
  return newest?.file
}

/**
 * 启动时检查上一次原生崩溃：把 crashpad 的 `.dmp` 复制到 crash-reports，
 * 并写一份带路径的元数据，用户只需要收集一个目录。
 */
export function recordLastNativeCrash(): string | null {
  let report: ReturnType<typeof crashReporter.getLastCrashReport>
  try {
    report = crashReporter.getLastCrashReport()
  } catch {
    return null
  }
  if (!report) return null

  const dir = crashReportsDir()
  const dumps = listDumpFiles()
  const sourceDump = newestDump(dumps)
  // uploadToServer:false 时可能返回尚未上传、id 为空的记录；用 dump 文件名兜底去重。
  const crashId =
    report.id.length > 0
      ? report.id
      : sourceDump !== undefined
        ? path.basename(sourceDump, '.dmp')
        : `unknown-${Date.now()}`
  const jsonFile = path.join(dir, `native-${safePart(crashId)}.json`)
  if (fs.existsSync(jsonFile)) return null

  let copiedDump: string | null = null
  if (sourceDump !== undefined) {
    try {
      fs.mkdirSync(dir, { recursive: true })
      copiedDump = path.join(dir, `native-${safePart(crashId)}.dmp`)
      fs.copyFileSync(sourceDump, copiedDump)
    } catch {
      copiedDump = null
    }
  }

  const crashTime =
    report.date instanceof Date && !Number.isNaN(report.date.getTime())
      ? report.date.toISOString()
      : new Date().toISOString()
  const payload = buildPayload({
    kind: 'native-crash',
    details: {
      crashDate: crashTime,
      crashId: report.id,
      crashDumps: dumps,
      sourceDump: sourceDump ?? null,
      copiedDump,
    },
  })
  return writeJson(jsonFile, payload) ? jsonFile : null
}
