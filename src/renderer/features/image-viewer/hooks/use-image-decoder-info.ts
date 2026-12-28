import { useEffect, useState } from 'react'
import { probeImageDecoder, type ImageDecoderInfo } from '../utils/decoder-info.js'

interface DecoderState {
  url: string
  info: ImageDecoderInfo | null
}

export function useImageDecoderInfo(
  url: string,
  mimeType: string | undefined,
  enabled: boolean,
): ImageDecoderInfo | null {
  const [state, setState] = useState<DecoderState | null>(null)
  const info = state?.url === url && enabled ? state.info : null

  useEffect(() => {
    if (!enabled || !mimeType) return
    const controller = new AbortController()
    let cancelled = false
    void probeImageDecoder(url, mimeType, controller.signal).then((result) => {
      if (!cancelled) setState({ url, info: result })
    })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [url, mimeType, enabled])

  return info
}
