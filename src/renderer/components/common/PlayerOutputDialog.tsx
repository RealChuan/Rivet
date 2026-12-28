import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlayerOutputInfo } from '@shared/types/index.js'
import { PLAYER_DEFINITIONS } from '@shared/constants/index.js'
import { playerApi } from '../../api/player.js'
import { Button, GlassDialog } from '../ui/index.js'

/**
 * 外部播放器命令行错误输出弹窗：内容可能很长，使用可缩放弹窗 + 内部滚动展示完整输出。
 */
export const PlayerOutputDialog = () => {
  const { t } = useTranslation()
  const [info, setInfo] = useState<PlayerOutputInfo | null>(null)

  useEffect(() => playerApi.onOutput((next) => setInfo(next)), [])

  if (info === null) return null

  const definition = PLAYER_DEFINITIONS.find((entry) => entry.id === info.playerId)
  const playerName = definition?.displayName ?? info.playerId
  const hasOutput = info.output.trim().length > 0

  return (
    <GlassDialog
      open
      onClose={() => setInfo(null)}
      resizable
      width={720}
      height={520}
      minWidth={420}
      minHeight={300}
    >
      <div className="flex flex-col h-full min-h-0 gap-3">
        <h2 className="text-sm font-semibold text-text shrink-0">
          {t(($) => $.playerOutput.title, { player: playerName })}
        </h2>
        <pre
          data-testid="player-output"
          className="flex-1 min-h-0 overflow-auto rounded-md border border-border bg-surface p-3 font-mono text-xs text-text whitespace-pre-wrap wrap-break-word"
        >
          {hasOutput ? info.output : t(($) => $.playerOutput.empty, { code: info.exitCode ?? '-' })}
        </pre>
        <div className="flex justify-end shrink-0">
          <Button
            type="button"
            variant="secondary"
            className="px-3.5 py-1.5 text-xs"
            onClick={() => setInfo(null)}
          >
            {t(($) => $.common.action.close)}
          </Button>
        </div>
      </div>
    </GlassDialog>
  )
}

export default PlayerOutputDialog
