import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FontPicker } from './FontPicker.js'

describe('FontPicker', () => {
  it('renders each option in its own typeface and supports arrow navigation', async () => {
    render(<FontPicker value="Geist Variable" onChange={vi.fn()} />)

    await userEvent.click(screen.getByTestId('font-family'))
    const options = await screen.findAllByRole('option')
    expect(options[0]?.style.fontFamily).toBe('Geist Variable')
    expect(options[1]?.style.fontFamily).toBe('Geist Mono Variable')

    const search = screen.getByRole('textbox')
    search.focus()
    await userEvent.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(options[0])

    await userEvent.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(options[1])

    await userEvent.keyboard('{ArrowUp}')
    expect(document.activeElement).toBe(options[0])
  })
})
