import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FILE_KIND, FILE_KIND_ORDER } from '@shared/constants/index.js'
import { FileKindFilter } from './FileKindFilter.js'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string | ((ns: unknown) => unknown)) => {
      if (typeof key === 'function') {
        const path: string[] = []
        const proxy = new Proxy(
          {},
          {
            get(_target, prop) {
              if (typeof prop === 'string') path.push(prop)
              return proxy
            },
          },
        )
        key(proxy)
        return path.join('.')
      }
      return key
    },
    i18n: { language: 'en-US' },
  }),
}))

interface MockSelectProps {
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  testId?: string
  ariaLabel?: string
}

vi.mock('../../../components/ui/index.js', () => ({
  Select: ({ value, onChange, options, testId, ariaLabel }: MockSelectProps) => (
    <select
      data-testid={testId}
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}))

describe('FileKindFilter', () => {
  it('defaults to all and offers every coarse kind', () => {
    render(<FileKindFilter value={undefined} onChange={vi.fn()} />)
    const select = screen.getByTestId<HTMLSelectElement>('file-kind-filter')
    expect(select.value).toBe('all')
    expect(select.getAttribute('aria-label')).toBe('fileExplorerList.typeFilter')
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(FILE_KIND_ORDER.length + 1)
    expect(options[0]?.textContent).toBe('fileExplorerList.allTypes')
    expect(options[1]?.getAttribute('value')).toBe(FILE_KIND.DIRECTORY)
    expect(options[options.length - 1]?.getAttribute('value')).toBe(FILE_KIND.OTHER)
  })

  it('reports the selected kind and clears back to all', () => {
    const onChange = vi.fn()
    render(<FileKindFilter value={undefined} onChange={onChange} />)
    const select = screen.getByTestId<HTMLSelectElement>('file-kind-filter')

    fireEvent.change(select, { target: { value: FILE_KIND.IMAGE } })
    expect(onChange).toHaveBeenCalledWith(FILE_KIND.IMAGE)

    fireEvent.change(select, { target: { value: 'all' } })
    expect(onChange).toHaveBeenCalledWith(undefined)
  })

  it('shows the currently selected kind', () => {
    render(<FileKindFilter value={FILE_KIND.VIDEO} onChange={vi.fn()} />)
    expect(screen.getByTestId<HTMLSelectElement>('file-kind-filter').value).toBe(FILE_KIND.VIDEO)
  })
})
