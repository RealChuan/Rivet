export const PLAYER_IDS = ['mpv', 'vlc'] as const

export type PlayerId = (typeof PLAYER_IDS)[number]

export interface PlayerDefinition {
  readonly id: PlayerId
  /** 产品名，无需翻译。 */
  readonly displayName: string
  /** 运行平台（process.platform），菜单与设置页只展示当前平台可用的播放器。 */
  readonly platforms: readonly string[]
  /** 设置页附加参数输入框的示例参数，使用该播放器自身支持的命令行选项。 */
  readonly argsPlaceholder: string
}

export const PLAYER_DEFINITIONS: readonly PlayerDefinition[] = [
  {
    id: 'mpv',
    displayName: 'mpv',
    platforms: ['win32', 'darwin', 'linux'],
    argsPlaceholder: '--hwdec=auto-safe',
  },
  {
    id: 'vlc',
    displayName: 'vlc',
    platforms: ['win32', 'darwin', 'linux'],
    argsPlaceholder: '--avcodec-hw=any',
  },
]
