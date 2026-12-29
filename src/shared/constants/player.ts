import { PROTOCOL, type ProtocolType } from './protocol.js'

export const PLAYER_IDS = ['mpv', 'vlc', 'potplayer'] as const

export type PlayerId = (typeof PLAYER_IDS)[number]

export interface PlayerDefinition {
  readonly id: PlayerId
  /** 产品名，无需翻译。 */
  readonly displayName: string
  /** 运行平台（process.platform），菜单与设置页只展示当前平台可用的播放器。 */
  readonly platforms: readonly string[]
  /** 支持的连接协议，菜单只展示当前会话协议可用的播放器。 */
  readonly protocols: readonly ProtocolType[]
  /** 设置页附加参数输入框的示例参数，使用该播放器自身支持的命令行选项。 */
  readonly argsPlaceholder: string
}

export const PLAYER_DEFINITIONS: readonly PlayerDefinition[] = [
  {
    id: 'mpv',
    displayName: 'mpv',
    platforms: ['win32', 'darwin', 'linux'],
    protocols: [PROTOCOL.SFTP, PROTOCOL.SMB, PROTOCOL.WEBDAV, PROTOCOL.S3],
    argsPlaceholder: '--hwdec=auto-safe',
  },
  {
    id: 'vlc',
    displayName: 'vlc',
    platforms: ['win32', 'darwin', 'linux'],
    protocols: [PROTOCOL.SFTP, PROTOCOL.SMB, PROTOCOL.WEBDAV, PROTOCOL.S3],
    argsPlaceholder: '--avcodec-hw=any',
  },
  {
    id: 'potplayer',
    displayName: 'PotPlayer',
    platforms: ['win32'],
    protocols: [PROTOCOL.WEBDAV, PROTOCOL.S3],
    argsPlaceholder: '/seek=00:00:10',
  },
]
