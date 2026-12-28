import { isWindowChromeMode, type WindowChromeMode } from '@shared/types/window-chrome.js'

/** preload 同步注入的窗口 chrome 模式；测试环境没有 preload 时回退自绘标题栏。 */
export function getWindowChrome(): WindowChromeMode {
  const value = window.electronAPI?.env?.windowChrome
  return isWindowChromeMode(value) ? value : 'custom'
}

/** preload 同步注入的运行平台；测试环境回退为空串，视为不匹配任何平台专属播放器。 */
export function getPlatform(): string {
  const value = window.electronAPI?.env?.platform
  return typeof value === 'string' ? value : ''
}
