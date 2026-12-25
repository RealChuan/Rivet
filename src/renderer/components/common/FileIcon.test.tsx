import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FileIcon } from './FileIcon.js'

describe('FileIcon', () => {
  it('should render file icon for file type', () => {
    const { container } = render(<FileIcon type="file" />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
  })

  it('should render directory icon for directory type', () => {
    const { container } = render(<FileIcon type="directory" />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
  })

  it('should apply default size classes', () => {
    const { container } = render(<FileIcon type="file" />)
    const svg = container.querySelector('svg')
    if (!svg) throw new Error('SVG not found')
    const classList = svg.getAttribute('class') ?? ''
    expect(classList).toContain('size-4')
  })

  it('should apply custom className', () => {
    const { container } = render(<FileIcon type="file" className="size-6" />)
    const svg = container.querySelector('svg')
    if (!svg) throw new Error('SVG not found')
    const classList = svg.getAttribute('class') ?? ''
    expect(classList).toContain('size-6')
  })

  it('should render directory icon with fill color', () => {
    const { container } = render(<FileIcon type="directory" />)
    const svg = container.querySelector('svg')
    if (!svg) throw new Error('SVG not found')
    const path = svg.querySelector('path')
    expect(path).not.toBeNull()
    expect(svg.getAttribute('fill')).not.toBeNull()
  })

  it('should render file icon with stroke', () => {
    const { container } = render(<FileIcon type="file" />)
    const svg = container.querySelector('svg')
    if (!svg) throw new Error('SVG not found')
    expect(svg.getAttribute('stroke')).not.toBeNull()
  })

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
