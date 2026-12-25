import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { FileInfo } from '@shared/types/index.js'
import { ImageInfoPanel } from './ImageInfoPanel.js'

const FILE: FileInfo = {
  name: 'holiday.png',
  type: 'file',
  size: 5,
  modifyTime: 1700000000000,
  absolutePath: '/photos/holiday.png',
  isHidden: false,
}

describe('ImageInfoPanel', () => {
  it('shows unique decoder and file information rows', () => {
    render(
      <ImageInfoPanel
        file={FILE}
        dimensions={{ width: 1920, height: 1080 }}
        decoderInfo={{ animated: true, frameCount: 24, colorSpace: 'sRGB' }}
      />,
    )

    expect(screen.getByText('imageViewer.info.title')).not.toBeNull()
    expect(screen.getByText('PNG')).not.toBeNull()
    expect(screen.getByText('1920 × 1080')).not.toBeNull()
    expect(screen.getByText('16:9')).not.toBeNull()
    expect(screen.getByText('2.1 MP')).not.toBeNull()
    expect(screen.getByText('imageViewer.info.frames')).not.toBeNull()
    expect(screen.getByText('sRGB')).not.toBeNull()
    expect(screen.getByText('5 B')).not.toBeNull()
    expect(screen.getByText('imageViewer.info.modified')).not.toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('hides decoder-only rows while decoder info is unavailable', () => {
    render(
      <ImageInfoPanel file={FILE} dimensions={{ width: 100, height: 100 }} decoderInfo={null} />,
    )

    expect(screen.queryByText('imageViewer.info.animation')).toBeNull()
    expect(screen.queryByText('imageViewer.info.colorSpace')).toBeNull()
    expect(screen.getByText('1:1')).not.toBeNull()
    expect(screen.queryByText('imageViewer.info.owner')).toBeNull()
    expect(screen.queryByText('imageViewer.info.permissions')).toBeNull()
  })

  it('shows MIME type, path and SFTP metadata when available', () => {
    render(
      <ImageInfoPanel
        file={{ ...FILE, owner: 'alice', mode: 0o640, absolutePath: '/photos/2026/holiday.png' }}
        dimensions={{ width: 1920, height: 1080 }}
        decoderInfo={null}
      />,
    )

    expect(screen.getByText('image/png')).not.toBeNull()
    expect(screen.getByText('imageViewer.info.mimeType')).not.toBeNull()
    expect(screen.getByText('alice')).not.toBeNull()
    expect(screen.getByText('imageViewer.info.owner')).not.toBeNull()
    expect(screen.getByText('rw-r-----')).not.toBeNull()
    expect(screen.getByText('imageViewer.info.permissions')).not.toBeNull()
    expect(screen.getByText('imageViewer.info.path')).not.toBeNull()
    expect(screen.getByText('/photos/2026/holiday.png')).not.toBeNull()
  })
})
