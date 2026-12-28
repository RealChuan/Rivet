export const THEME = {
  LIGHT: 'light',
  DARK: 'dark',
  SYSTEM: 'system',
} as const

export type Theme = (typeof THEME)[keyof typeof THEME]
export type ResolvedTheme = typeof THEME.LIGHT | typeof THEME.DARK

export const DEFAULT_THEME_VALUE = THEME.SYSTEM
export const THEME_VALUES: Theme[] = [THEME.LIGHT, THEME.DARK, THEME.SYSTEM]

/** 界面基础字体族：默认是随应用打包的 Geist，可改为任意系统字体族名。 */
export const DEFAULT_UI_FONT_FAMILY = 'Geist Variable'

/** 界面最小字号（px）：默认 12 与最小档 token 一致，其余字号按 所选 / DEFAULT 等比缩放。 */
export const UI_FONT_SIZE = {
  MIN: 10,
  MAX: 20,
  DEFAULT: 12,
} as const

export const TOAST_TYPE = {
  SUCCESS: 'success',
  ERROR: 'error',
  INFO: 'info',
  WARNING: 'warning',
} as const

export type ToastType = (typeof TOAST_TYPE)[keyof typeof TOAST_TYPE]

export const FILE_TYPE = {
  FILE: 'file',
  DIRECTORY: 'directory',
} as const

export type FileType = (typeof FILE_TYPE)[keyof typeof FILE_TYPE]

/** 点关闭按钮时的行为：最小化到托盘（保持连接与传输）或退出应用 */
export const CLOSE_BEHAVIOR = {
  TRAY: 'tray',
  QUIT: 'quit',
} as const

export type CloseBehavior = (typeof CLOSE_BEHAVIOR)[keyof typeof CLOSE_BEHAVIOR]

export const HOST_KEY_DIALOG_TYPE = {
  UNKNOWN: 'unknown',
  MISMATCH: 'mismatch',
} as const

export type HostKeyDialogType = (typeof HOST_KEY_DIALOG_TYPE)[keyof typeof HOST_KEY_DIALOG_TYPE]

export const FILE_VIEW_MODE = {
  LIST: 'list',
  GRID: 'grid',
} as const

export type FileViewMode = (typeof FILE_VIEW_MODE)[keyof typeof FILE_VIEW_MODE]

export const SETTINGS_SECTION = {
  GENERAL: 'general',
  APPEARANCE: 'appearance',
  TRANSFER: 'transfer',
  FILES: 'files',
  PLAYBACK: 'playback',
  TERMINAL: 'terminal',
  MAINTENANCE: 'maintenance',
} as const

export type SettingsSection = (typeof SETTINGS_SECTION)[keyof typeof SETTINGS_SECTION]

export const DIALOG_SIZE = {
  STANDARD: { width: 420, height: 400 },
  MEDIUM: { width: 500, height: 360 },
  LARGE: { width: 550, height: 500 },
  EXTRA_LARGE: { width: 700, height: 550 },
} as const
