import type {
  CloseBehavior,
  FileExplorerSortField,
  FileGroupBy,
  FileViewLayout,
  FolderOrder,
  IconSize,
  PlayerId,
  RowDensity,
  SortOrderWithDirection,
  SupportedLanguageLiteral,
  Theme,
} from '@shared/constants/index.js'

/**
 * UI 设置接口
 * 存储用户界面相关的配置偏好
 */
export interface UiSettings {
  /**
   * 外观主题
   * - light: 亮色主题
   * - dark: 暗色主题
   * - system: 跟随系统主题
   */
  appearance: Theme

  /**
   * 语言设置
   * - 'zh-CN': 简体中文
   * - 'en-US': 英文
   * - '': 跟随系统语言
   */
  locale: SupportedLanguageLiteral | ''

  /** 是否显示以 `.` 开头的隐藏条目 */
  showHiddenFiles: boolean

  /**
   * 关闭主窗口时的行为
   * - tray: 隐藏到系统托盘，连接与传输继续
   * - quit: 退出应用
   */
  closeBehavior: CloseBehavior

  /** 终端字号（px） */
  terminalFontSize: number

  /** 界面基础字体族名（CSS font-family 名称），终端等宽字体不受影响 */
  fontFamily: string

  /** 界面最小字号（px），其余字号按比例缩放 */
  minFontSize: number
}

/**
 * 文件浏览区单个连接的显示与排序偏好。
 */
export interface FileViewPreferences {
  layout: FileViewLayout
  rowDensity: RowDensity
  iconSize: IconSize
  sortBy: FileExplorerSortField
  sortOrder: SortOrderWithDirection
  folderOrder: FolderOrder
  groupBy: FileGroupBy
}

/** connectionId → 该连接的文件浏览显示偏好。 */
export type FileViewPreferencesMap = Record<string, FileViewPreferences>

/**
 * 传输设置接口
 * 存储传输任务的并发与带宽配置
 */
export interface TransferSettings {
  maxUploadConcurrency: number
  maxDownloadConcurrency: number
  /** 文件夹任务内部的在途文件数，与任务级并发独立。 */
  maxUploadFolderConcurrency: number
  maxDownloadFolderConcurrency: number
  /** 上传限速（字节/秒），`0` 表示不限速。 */
  maxUploadBytesPerSecond: number
  /** 下载限速（字节/秒），`0` 表示不限速。 */
  maxDownloadBytesPerSecond: number
}

/**
 * 单个外部播放器的配置：可执行文件路径与附加启动参数。
 */
export interface PlayerConfig {
  path: string
  args: string[]
}

/**
 * 外部播放器设置：按播放器分项保存。
 */
export type PlayerSettings = Record<PlayerId, PlayerConfig>
