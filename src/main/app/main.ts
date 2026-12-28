/**
 * Rivet 主进程入口
 *
 * 职责：
 * 1. 注册全局 IPC 处理器
 * 2. 初始化应用配置、日志、业务 IPC
 * 3. 创建唯一主窗口
 */

import { app, session, type WebContents } from 'electron'

import { APP_NAME, rendererCsp } from '@shared/constants/index.js'
import { initializeI18n } from '../i18n/index.js'
import { setupIpcHandlers } from '../ipc/index.js'
import { cleanupPlayerLogs } from '../player/output.js'
import { cleanupPlayerPlaylists } from '../player/playlist.js'
import {
  registerImageSchemePrivileges,
  setupImageProtocol,
} from '../protocol/image-protocol-register.js'
import { applyPersistedConcurrency, applyPersistedSpeedLimits } from '../services/transfer/index.js'
import { getUiSettings, initializeStores } from '../stores/index.js'
import { startCrashReporter } from '../utils/crash-reports.js'
import { logger } from '../utils/index.js'
import {
  createMainWindow,
  getMainWindow,
  requestQuitFromTray,
  setupAppLifecycle,
  setupTray,
  showMainWindow,
} from './index.js'

app.setName(APP_NAME)
app.enableSandbox()
registerImageSchemePrivileges()

/** 配置是整份 JSON 原子写，两个进程会互相覆盖；第二次启动只唤起已有窗口。 */
function acquireSingleInstanceLock(): boolean {
  if (app.requestSingleInstanceLock()) return true

  logger.info('Another instance is already running, focusing it and exiting')
  app.exit(0)
  return false
}

function bootstrap(): void {
  logger.info('App ready, initializing...')

  // 拒绝所有权限，仅主窗口可枚举本机字体（设置里的基础字体列表）
  const isLocalFontsAllowed = (webContents: WebContents | null, permission: string): boolean =>
    permission === 'local-fonts' && getMainWindow()?.webContents === webContents
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(isLocalFontsAllowed(webContents, permission))
  })
  session.defaultSession.setPermissionCheckHandler((webContents, permission) =>
    isLocalFontsAllowed(webContents, permission),
  )
  session.defaultSession.setDevicePermissionHandler(() => false)

  // 通过 HTTP 头增强 CSP（与 index.html meta 的生产/开发策略保持一致）
  const csp = rendererCsp(!app.isPackaged)

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    })
  })

  initializeStores()
  void cleanupPlayerPlaylists(app.getPath('temp'))
  void cleanupPlayerLogs(app.getPath('temp'))
  initializeI18n(getUiSettings().locale)
  applyPersistedConcurrency()
  applyPersistedSpeedLimits()
  setupIpcHandlers()
  setupImageProtocol()
  createMainWindow()
  setupTray({ onShow: showMainWindow, onQuit: requestQuitFromTray })
}

function start(): void {
  if (!acquireSingleInstanceLock()) return

  app.on('second-instance', () => {
    showMainWindow()
  })

  startCrashReporter()
  void app.whenReady().then(bootstrap)
  setupAppLifecycle()
}

start()
