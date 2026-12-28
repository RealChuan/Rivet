import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerOutputInfo } from '@shared/types/index.js'
import { PlayerOutputDialog } from './PlayerOutputDialog.js'

let outputHandler: ((info: PlayerOutputInfo) => void) | undefined

const playerApiMock = vi.hoisted(() => ({
  onOutput: vi.fn((handler: (info: PlayerOutputInfo) => void) => {
    outputHandler = handler
    return () => undefined
  }),
}))

vi.mock('../../api/player.js', () => ({ playerApi: playerApiMock }))

describe('PlayerOutputDialog', () => {
  beforeEach(() => {
    outputHandler = undefined
    vi.clearAllMocks()
  })

  it('shows the full player output when an output event arrives and closes on button click', () => {
    render(<PlayerOutputDialog />)
    expect(screen.queryByTestId('player-output')).toBeNull()

    const output = 'line 1\nsftp error: Impossible to open the connection\nline 3'
    act(() => {
      outputHandler?.({ playerId: 'vlc', output, exitCode: null })
    })

    const pre = screen.getByTestId('player-output')
    expect(pre.textContent).toBe(output)
    expect(pre.className).toContain('overflow-auto')

    fireEvent.click(screen.getByRole('button', { name: 'common.action.close' }))
    expect(screen.queryByTestId('player-output')).toBeNull()
  })

  it('shows exit code message when the player exits without output', () => {
    render(<PlayerOutputDialog />)
    act(() => {
      outputHandler?.({ playerId: 'mpv', output: '', exitCode: 2 })
    })

    expect(screen.getByTestId('player-output').textContent).toBe('playerOutput.empty')
  })
})
