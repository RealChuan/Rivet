import type { PlayerId } from '../constants/player.js'

/** 外部播放器启动/播放期间的命令行输出。 */
export interface PlayerOutputInfo {
  playerId: PlayerId
  /** 完整捕获到的输出（标准输出与标准错误，或播放器日志文件内容）。 */
  output: string
  /** 进程退出码；运行中捕获到错误时为 null。 */
  exitCode: number | null
}
