import type { FileInfo } from '@shared/types/index.js'
import { buildImageUrl } from '@shared/utils/index.js'
import { unwrap } from './result.js'

export const imageApi = {
  sourceUrl: (sessionId: string, file: FileInfo, attempt = 0): string =>
    buildImageUrl(sessionId, file, attempt),

  getThumbnail: async (sessionId: string, file: FileInfo): Promise<Uint8Array | null> =>
    unwrap(await window.electronAPI.image.getThumbnail(sessionId, file)),

  putThumbnail: async (sessionId: string, file: FileInfo, data: Uint8Array): Promise<void> => {
    unwrap(await window.electronAPI.image.putThumbnail(sessionId, file, data))
  },

  setActive: async (sessionId: string, file: FileInfo | null): Promise<{ cached: boolean }> =>
    unwrap(await window.electronAPI.image.setActive(sessionId, file)),

  saveAs: async (
    sessionId: string,
    file: FileInfo,
  ): Promise<{ canceled: boolean; filePath?: string | undefined }> =>
    unwrap(await window.electronAPI.image.saveAs(sessionId, file)),
}
