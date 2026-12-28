import { describe, expect, it, vi } from 'vitest'
import {
  appendPlayerOutput,
  createPlayerOutputReporter,
  isPlayerErrorOutput,
  MAX_PLAYER_OUTPUT_LENGTH,
  PLAYER_QUICK_EXIT_WINDOW_MS,
} from './output.js'

describe('player output helpers', () => {
  it('detects error output in English and Chinese', () => {
    expect(isPlayerErrorOutput('sftp error: Impossible to open the connection')).toBe(true)
    expect(isPlayerErrorOutput('No protocol handler found to open URL smb://...')).toBe(true)
    expect(isPlayerErrorOutput('无法打开 MRL')).toBe(true)
    expect(isPlayerErrorOutput(' (+) Video --vid=1\nmain: end of playlist, exiting')).toBe(false)
  })

  it('caps very long output while keeping the beginning', () => {
    const output = appendPlayerOutput('a'.repeat(MAX_PLAYER_OUTPUT_LENGTH), 'tail')
    expect(output.length).toBe(MAX_PLAYER_OUTPUT_LENGTH)
  })

  it('does not report while the player is running; reports full output on quick error exit', () => {
    vi.useFakeTimers()
    try {
      const notify = vi.fn()
      const reporter = createPlayerOutputReporter('mpv', notify)
      reporter.append('normal line\n')
      reporter.append('error: failed to open\n')
      reporter.append('trailing line\n')
      vi.advanceTimersByTime(1_000)
      expect(notify).not.toHaveBeenCalled()

      reporter.finish(2)
      expect(notify).toHaveBeenCalledTimes(1)
      expect(notify).toHaveBeenCalledWith({
        playerId: 'mpv',
        output: 'normal line\nerror: failed to open\ntrailing line\n',
        exitCode: 2,
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores errors logged during long playback when the player finally exits', () => {
    vi.useFakeTimers()
    try {
      const notify = vi.fn()
      const reporter = createPlayerOutputReporter('vlc', notify)
      reporter.append('hw decoder error: falling back to software\n')
      vi.advanceTimersByTime(PLAYER_QUICK_EXIT_WINDOW_MS + 1_000)
      reporter.append('more output\n')
      reporter.finish(1)
      expect(notify).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports quick abnormal exits with output or empty output', () => {
    const abnormal = vi.fn()
    const reporter = createPlayerOutputReporter('mpv', abnormal)
    reporter.append('some info\n')
    reporter.finish(3)
    expect(abnormal).toHaveBeenCalledWith({
      playerId: 'mpv',
      output: 'some info\n',
      exitCode: 3,
    })

    const empty = vi.fn()
    const emptyReporter = createPlayerOutputReporter('mpv', empty)
    emptyReporter.finish(2)
    expect(empty).toHaveBeenCalledWith({ playerId: 'mpv', output: '', exitCode: 2 })
  })

  it('stays quiet on clean playback exit and clean quick exit', () => {
    const clean = vi.fn()
    const cleanReporter = createPlayerOutputReporter('mpv', clean)
    cleanReporter.append(' (+) Video --vid=1\n')
    cleanReporter.finish(0)
    expect(clean).not.toHaveBeenCalled()
  })
})
