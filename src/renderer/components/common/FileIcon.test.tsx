import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FileIcon } from './FileIcon.js'

describe('FileIcon', () => {
  it('should render different SVGs for file and directory', () => {
    const { container: fileContainer } = render(<FileIcon type="file" />)
    const { container: dirContainer } = render(<FileIcon type="directory" />)
    const fileSvg = fileContainer.querySelector('svg')
    const dirSvg = dirContainer.querySelector('svg')
    if (!fileSvg || !dirSvg) throw new Error('SVGs not found')
    expect(fileSvg.innerHTML).not.toBe(dirSvg.innerHTML)
  })

  it('不同后缀渲染不同图标', () => {
    const { container: zipContainer } = render(<FileIcon type="file" name="a.zip" />)
    const { container: pdfContainer } = render(<FileIcon type="file" name="a.pdf" />)
    const zipSvg = zipContainer.querySelector('svg')
    const pdfSvg = pdfContainer.querySelector('svg')
    if (!zipSvg || !pdfSvg) throw new Error('SVGs not found')
    expect(zipSvg.innerHTML).not.toBe(pdfSvg.innerHTML)
  })

  it('未知后缀回退到通用文件图标', () => {
    const { container } = render(<FileIcon type="file" name="a.unknownext" />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
  })
})
