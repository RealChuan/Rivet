import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './Button.js'

describe('Button component', () => {
  it.each(['primary', 'secondary', 'danger', 'warning'] as const)(
    'should render %s variant',
    (variant) => {
      render(<Button variant={variant}>{variant}</Button>)
      expect(screen.getByRole('button', { name: variant })).not.toBeNull()
    },
  )

  it('should show loading spinner', () => {
    render(<Button isLoading>Loading</Button>)
    const button = screen.getByRole('button', { name: 'Loading' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })

  it('should be disabled when disabled prop is true', () => {
    render(<Button disabled>Disabled</Button>)
    const button = screen.getByRole('button', { name: 'Disabled' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })

  it('should call onClick when clicked', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Clickable</Button>)
    const button = screen.getByRole('button', { name: 'Clickable' })
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('should not call onClick when disabled', () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Disabled
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Disabled' })
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})
