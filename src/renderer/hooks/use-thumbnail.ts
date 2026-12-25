import { useEffect, useRef, useSyncExternalStore } from 'react'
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
  const priorityRef = useRef(highPriority)
  const snapshot = useSyncExternalStore(
    service.subscribe,
    () => service.getSnapshot(key),
    () => service.getSnapshot(key),
  )

  useEffect(() => {
    priorityRef.current = highPriority
    service.setPriority(sessionId, file, highPriority)
  }, [service, sessionId, file, highPriority])

  useEffect(() => {
    service.ensure(sessionId, file, priorityRef.current)
    return () => service.release(sessionId, file)
  }, [service, sessionId, file])

  return snapshot
}
