import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Switch } from './Switch.js'

const ariaChecked = (name: string) =>
  screen.getByRole('switch', { name }).getAttribute('aria-checked')

describe('Switch', () => {
  it('按 checked 渲染开关状态', () => {
    const { rerender } = render(<Switch checked={false} aria-label="flag" />)
    expect(ariaChecked('flag')).toBe('false')

    rerender(<Switch checked aria-label="flag" />)
    expect(ariaChecked('flag')).toBe('true')
  })

  it('点击时回调新状态', async () => {
    const onChange = vi.fn()
    render(<Switch checked={false} onChange={onChange} aria-label="flag" />)

    await userEvent.click(screen.getByRole('switch', { name: 'flag' }))

    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('disabled 时不回调', async () => {
    const onChange = vi.fn()
    render(<Switch checked={false} onChange={onChange} disabled aria-label="flag" />)

    await userEvent.click(screen.getByRole('switch', { name: 'flag' }))

    expect(onChange).not.toHaveBeenCalled()
  })
})
