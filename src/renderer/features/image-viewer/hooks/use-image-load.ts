import { useState, type SyntheticEvent } from 'react'

export type ImageLoadStatus = 'loading' | 'loaded' | 'error'

export interface ImageLoadState {
  status: ImageLoadStatus
  width: number
  height: number
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void
  onError: () => void
}

type SettledState =
  | { url: string; status: 'loaded'; width: number; height: number }
  | { url: string; status: 'error'; width: 0; height: 0 }

export function useImageLoad(url: string): ImageLoadState {
  const [settled, setSettled] = useState<SettledState | null>(null)
  const current = settled?.url === url ? settled : null

  return {
    status: current?.status ?? 'loading',
    width: current?.width ?? 0,
    height: current?.height ?? 0,
    onLoad: (event) => {
      const target = event.currentTarget
      setSettled({
        url,
        status: 'loaded',
        width: target.naturalWidth,
        height: target.naturalHeight,
      })
    },
    onError: () => {
      setSettled({ url, status: 'error', width: 0, height: 0 })
    },
  }
}
