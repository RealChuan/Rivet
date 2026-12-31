import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SORT_ORDER } from '@shared/constants/sort.js'
import { FILE_DATA_SELECTOR } from '../utils/data-attributes.js'
import { FileDetailsHeader } from './FileDetailsHeader.js'

const defaultColumnWidths = {
  name: 300,
  permissions: 100,
  owner: 100,
  kind: 100,
  size: 100,
  modifyTime: 150,
}

const defaultProps = {
  columnWidths: defaultColumnWidths,
  sortBy: 'name' as const,
  sortOrder: SORT_ORDER.ASC as typeof SORT_ORDER.ASC,
  onSort: vi.fn(),
  onResizeStart: vi.fn(),
  isSftp: true,
}

describe('FileDetailsHeader', () => {
  it('should render column headers', () => {
    render(<FileDetailsHeader {...defaultProps} />)
    expect(screen.getByText('fileExplorerList.name')).not.toBeNull()
    expect(screen.getByText('fileExplorerList.permissions')).not.toBeNull()
    expect(screen.getByText('fileExplorerList.owner')).not.toBeNull()
    expect(screen.getByText('fileExplorerList.type')).not.toBeNull()
    expect(screen.getByText('fileExplorerList.size')).not.toBeNull()
    expect(screen.getByText('fileExplorerList.dateModified')).not.toBeNull()
  })

  it('should hide permissions and owner columns in non-SFTP mode', () => {
    render(<FileDetailsHeader {...defaultProps} isSftp={false} />)
    expect(screen.queryByText('fileExplorerList.permissions')).toBeNull()
    expect(screen.queryByText('fileExplorerList.owner')).toBeNull()
  })

  it('should show sort indicator for current sort column', () => {
    render(<FileDetailsHeader {...defaultProps} sortBy="name" sortOrder={SORT_ORDER.ASC} />)
    const header = document.querySelector(FILE_DATA_SELECTOR.LIST_HEADER)
    if (!header) throw new Error('Header not found')
    const buttons = header.querySelectorAll('button')
    const nameButton = Array.from(buttons).find((b) =>
      b.textContent?.includes('fileExplorerList.name'),
    )
    if (!nameButton) throw new Error('Name button not found')
    const svg = nameButton.querySelector('svg')
    expect(svg).not.toBeNull()
  })

  it('should not show sort indicator for non-sort column', () => {
    render(<FileDetailsHeader {...defaultProps} sortBy="name" sortOrder={SORT_ORDER.ASC} />)
    const header = document.querySelector(FILE_DATA_SELECTOR.LIST_HEADER)
    if (!header) throw new Error('Header not found')
    const buttons = header.querySelectorAll('button')
    const sizeButton = Array.from(buttons).find((b) =>
      b.textContent?.includes('fileExplorerList.size'),
    )
    if (!sizeButton) throw new Error('Size button not found')
    const svg = sizeButton.querySelector('svg')
    expect(svg).toBeNull()
  })

  it.each([
    ['fileExplorerList.name', 'name'],
    ['fileExplorerList.type', 'kind'],
    ['fileExplorerList.size', 'size'],
    ['fileExplorerList.dateModified', 'modifyTime'],
  ])('should call onSort when clicking the %s column', (label, field) => {
    const onSort = vi.fn()
    render(<FileDetailsHeader {...defaultProps} onSort={onSort} />)
    const button = screen.getAllByRole('button').find((b) => b.textContent?.includes(label))
    if (!button) throw new Error(`${label} button not found`)
    fireEvent.click(button)
    expect(onSort).toHaveBeenCalledWith(field)
  })

  it('ascending rotates the icon upward and descending keeps it pointing down', () => {
    const { rerender } = render(
      <FileDetailsHeader {...defaultProps} sortBy="name" sortOrder={SORT_ORDER.ASC} />,
    )
    const header = document.querySelector(FILE_DATA_SELECTOR.LIST_HEADER)
    if (!header) throw new Error('Header not found')
    const nameButton = Array.from(header.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('fileExplorerList.name'),
    )
    if (!nameButton) throw new Error('Name button not found')
    const ascSvg = nameButton.querySelector('svg')
    if (!ascSvg) throw new Error('SVG not found')
    expect(ascSvg.getAttribute('class') ?? '').toContain('rotate-180')

    rerender(<FileDetailsHeader {...defaultProps} sortBy="name" sortOrder={SORT_ORDER.DESC} />)
    const descSvg = nameButton.querySelector('svg')
    if (!descSvg) throw new Error('SVG not found')
    expect(descSvg.getAttribute('class') ?? '').not.toContain('rotate-180')
  })
})
