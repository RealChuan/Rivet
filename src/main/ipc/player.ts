import { playerContract } from '@shared/contract/player.contract.js'
import { ok } from '@shared/domain/result.js'
import { playerService } from '../player/player-instance.js'
import { registerContract } from './register.js'

export function setupPlayerIpcHandlers(): void {
  registerContract(playerContract, {
    'player.play': async (playerId, sessionId, paths, startPath) => {
      await playerService.play(playerId, sessionId, paths, startPath)
      return ok(undefined)
    },
    'player.getPlayAddress': async (sessionId, path) =>
      ok(await playerService.getPlayAddress(sessionId, path)),
  })
}
