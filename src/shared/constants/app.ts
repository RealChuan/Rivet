/**
 * 应用程序基础配置常量
 */

/**
 * 应用程序名称
 */
export const APP_NAME = 'Rivet'

/**
 * 主窗口唯一标识
 */
export const MAIN_WINDOW_ID = 'mainwindow'

/**
 * 主窗口默认宽度（像素）
 */
export const DEFAULT_MAIN_WINDOW_WIDTH = 1100

/**
 * 主窗口最小宽度（像素）
 */
export const MIN_MAIN_WINDOW_WIDTH = 800

/**
 * 主窗口默认高度（像素）
 */
export const DEFAULT_MAIN_WINDOW_HEIGHT = 700

/**
 * 主窗口最小高度（像素）
 */
export const MIN_MAIN_WINDOW_HEIGHT = 600

export const MIN_PANEL_WIDTH = 100

/** 侧栏折叠为图标列时的宽度（px）。 */
export const COLLAPSED_SIDEBAR_WIDTH = 56

export const MAX_PANEL_WIDTH = 400

export const STORE_KEY = {
  UI: 'ui',
  TRANSFER: 'transfer',
  CONNECTIONS: 'connections',
  CONNECTION_SORT_ORDER: 'connectionSortOrder',
  BOOKMARKS: 'bookmarks',
  LAST_PATHS: 'lastPaths',
  PLAYER: 'player',
  FILE_VIEW_PREFERENCES: 'fileViewPreferences',
} as const

export type StoreKey = (typeof STORE_KEY)[keyof typeof STORE_KEY]

export const ROOT_PATH = '/'
export const DEFAULT_ROUTE = '/'

/** 子窗口默认宽度 */
export const DEFAULT_CHILD_WINDOW_WIDTH = DEFAULT_MAIN_WINDOW_WIDTH
/** 子窗口默认高度 */
export const DEFAULT_CHILD_WINDOW_HEIGHT = DEFAULT_MAIN_WINDOW_HEIGHT
/** 子窗口最小宽度 */
export const DEFAULT_CHILD_WINDOW_MIN_WIDTH = MIN_MAIN_WINDOW_WIDTH
/** 子窗口最小高度 */
export const DEFAULT_CHILD_WINDOW_MIN_HEIGHT = MIN_MAIN_WINDOW_HEIGHT
/** macOS 交通灯位置 */
export const MACOS_TRAFFIC_LIGHT_POSITION = { x: 16, y: 12 } as const
/** WCO 标题栏高度 */
export const TITLEBAR_HEIGHT = 36
/** WCO 覆盖层颜色（不透明表面色，与渲染层 --color-titlebar 同步） */
export const TITLEBAR_OVERLAY_COLORS = {
  light: { color: '#ffffff', symbolColor: '#171717' },
  dark: { color: '#1e1e1e', symbolColor: '#e5e5e5' },
} as const

/**
 * 窗口底色：有窗口材质时透明，否则与标题栏同色，
 * 否则加载瞬间会和标题栏出现色差。
 */
export const WINDOW_BACKGROUND = {
  TRANSPARENT: '#00000000',
  light: TITLEBAR_OVERLAY_COLORS.light.color,
  dark: TITLEBAR_OVERLAY_COLORS.dark.color,
} as const
/** 连接面板默认宽度 */
export const DEFAULT_CONNECTION_PANEL_WIDTH = 260
/** 传输队列面板收起态高度 */
export const QUEUE_PANEL_COLLAPSED_HEIGHT = 32
/** 传输队列面板展开态默认高度 */
export const DEFAULT_QUEUE_PANEL_HEIGHT = 260
/** 传输队列面板展开态最小高度 */
export const MIN_QUEUE_PANEL_HEIGHT = 160
/** 传输队列面板最大高度占内容区比例 */
export const MAX_QUEUE_PANEL_HEIGHT_RATIO = 0.7
