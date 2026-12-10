import * as Sentry from '@sentry/electron/main'
import { app, crashReporter } from 'electron'
import { scrubSentryEvent } from '@shared/utils/sentry-scrub.js'
import { crashReportsDir, recordLastNativeCrash } from '../utils/crash-reports.js'
import { logger } from '../utils/logger.js'

let sentryEnabled = false

/**
 * 没有任何 DSN 时 Sentry 无法初始化（minidump 集成也要求 DSN），
 * 这里至少让 Electron 把原生崩溃写成 `.dmp`，并记录上次崩溃是否发生过。
 */
function startLocalCrashReporter(): void {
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

export function initCrashReporting(): void {
  // 构建期注入优先于运行时：打包后在用户机器上不需要设置环境变量。
  const dsn = process.env.SENTRY_DSN ?? import.meta.env.VITE_SENTRY_DSN
  if (!dsn) {
    logger.info('Sentry disabled: no DSN, local crash reporter only')
    startLocalCrashReporter()
    return
  }

  const environment = app.isPackaged ? 'production' : 'development'
  try {
    Sentry.init({
      dsn,
      environment,
      beforeSend: scrubSentryEvent,
    })
    sentryEnabled = true
    logger.info('Sentry enabled', { environment })
  } catch (error) {
    logger.catch(error, { action: 'sentry-init' })
    logger.warn('Sentry init failed, falling back to local crash reporter')
    startLocalCrashReporter()
  }
}

/** 崩溃退出前给 Sentry 一点时间把事件发出去；未启用时是 no-op。 */
export async function flushSentry(timeoutMs = 2000): Promise<void> {
  if (!sentryEnabled) return
  await Sentry.flush(timeoutMs).catch(() => {})
}
