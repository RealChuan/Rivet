import { useEffect, useSyncExternalStore } from 'react'
import type { FileInfo } from '@shared/types/index.js'
import {
  thumbnailKeyOf,
  type ThumbnailService,
  type ThumbnailSnapshot,
} from '../utils/thumbnail-service.js'

export function useThumbnail(
  service: ThumbnailService,
  sessionId: string,
  file: FileInfo,
  highPriority: boolean,
): ThumbnailSnapshot {
  const key = thumbnailKeyOf(sessionId, file)
  const snapshot = useSyncExternalStore(
    service.subscribe,
    () => service.getSnapshot(key),
    () => service.getSnapshot(key),
  )

  useEffect(() => {
    service.ensure(sessionId, file, highPriority)
  }, [service, sessionId, file, highPriority])

  return snapshot
}
