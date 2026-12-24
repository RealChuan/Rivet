import { imageContract } from '@shared/contract/image.contract.js'
import { ok } from '@shared/domain/result.js'
import { imageService } from '../services/image-service.js'
import { registerContract } from './register.js'

export function setupImageIpcHandlers(): void {
  registerContract(imageContract, {
    'image.getThumbnail': async (sessionId, file) =>
      ok(await imageService.getThumbnail(sessionId, file)),
    'image.putThumbnail': async (sessionId, file, data) => {
      await imageService.putThumbnail(sessionId, file, data)
      return ok(undefined)
    },
    'image.setActive': async (sessionId, file) => ok(await imageService.setActive(sessionId, file)),
    'image.saveAs': async (sessionId, file) => ok(await imageService.saveAs(sessionId, file)),
  })
}
