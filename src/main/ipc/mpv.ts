import { mpvContract } from '@shared/contract/mpv.contract.js'
import { ok } from '@shared/domain/result.js'
import { mpvService } from '../mpv/mpv-instance.js'
import { registerContract } from './register.js'

export function setupMpvIpcHandlers(): void {
  registerContract(mpvContract, {
    'mpv.play': async (sessionId, paths, startPath) => {
      await mpvService.play(sessionId, paths, startPath)
      return ok(undefined)
    },
    'mpv.getPlayAddress': async (sessionId, path) =>
      ok(await mpvService.getPlayAddress(sessionId, path)),
  })
}
