import { fireEvent, render, screen } from '@testing-library/react'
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
  })

  it('collapses and expands its details', () => {
    render(<ImageInfoPanel file={FILE} dimensions={null} decoderInfo={null} />)

    expect(screen.getByText('PNG')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.info.toggle' }))
    expect(screen.queryByText('PNG')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'imageViewer.info.toggle' }))
    expect(screen.getByText('PNG')).not.toBeNull()
  })

  it('hides decoder-only rows while decoder info is unavailable', () => {
    render(
      <ImageInfoPanel file={FILE} dimensions={{ width: 100, height: 100 }} decoderInfo={null} />,
    )

    expect(screen.queryByText('imageViewer.info.animation')).toBeNull()
    expect(screen.queryByText('imageViewer.info.colorSpace')).toBeNull()
    expect(screen.getByText('1:1')).not.toBeNull()
  })
})
