import { formatColorSpace } from './image-info.js'

export interface ImageDecoderInfo {
  animated: boolean
  frameCount: number
  colorSpace?: string | undefined
}

/**
 * 用 WebCodecs `ImageDecoder` 读取解码器元数据：动画属性、帧数与首帧色彩空间。
 * 图片已加载后调用，原图流会命中本地磁盘缓存；不支持的类型或任何失败都返回 null。
 */
export async function probeImageDecoder(
  url: string,
  mimeType: string,
  signal: AbortSignal,
): Promise<ImageDecoderInfo | null> {
  if (typeof ImageDecoder === 'undefined') return null
  try {
    if (!(await ImageDecoder.isTypeSupported(mimeType))) return null
    if (signal.aborted) return null

    const response = await fetch(url, { signal })
    if (!response.ok || !response.body) return null

    const decoder = new ImageDecoder({ data: response.body, type: mimeType, preferAnimation: true })
    let frame: VideoFrame | undefined
    const handleAbort = (): void => {
      decoder.close()
    }
    signal.addEventListener('abort', handleAbort, { once: true })

    try {
      await decoder.tracks.ready
      await decoder.completed
      const track = decoder.tracks.selectedTrack
      if (!track) return null
      const { image } = await decoder.decode({ frameIndex: 0 })
      frame = image
      const colorSpace = formatColorSpace(frame.colorSpace)
      return {
        animated: track.animated,
        frameCount: Math.max(1, track.frameCount),
        ...(colorSpace ? { colorSpace } : {}),
      }
    } finally {
      signal.removeEventListener('abort', handleAbort)
      frame?.close()
      decoder.close()
    }
  } catch {
    return null
  }
}
