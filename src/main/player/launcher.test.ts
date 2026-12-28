import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { launchPlayer, type PlayerProcessExit } from './launcher.js'

describe('player launcher', () => {
  it('launches a short-lived process and rejects a missing executable', async () => {
    const handle = await launchPlayer(process.execPath, ['-e', 'process.exit(0)'])
    expect(typeof handle.onExit).toBe('function')
    expect(typeof handle.onOutput).toBe('function')

    await expect(
      launchPlayer(join(tmpdir(), `rivet-missing-player-${Date.now()}`), []),
    ).rejects.toThrow()
  })

  it('captures stdout, stderr and the exit code', async () => {
    const handle = await launchPlayer(process.execPath, [
      '-e',
      "process.stdout.write('out'); process.stderr.write('err'); process.exit(2)",
    ])
    const chunks: string[] = []
    handle.onOutput((chunk) => chunks.push(chunk))
    const exit = await new Promise<PlayerProcessExit>((resolve) => handle.onExit(resolve))

    expect(chunks.join('')).toContain('out')
    expect(chunks.join('')).toContain('err')
    expect(exit.exitCode).toBe(2)
  })

  it('replays buffered output when the listener attaches after process exit', async () => {
    const handle = await launchPlayer(process.execPath, ['-e', "process.stdout.write('late')"])
    await new Promise((resolve) => setTimeout(resolve, 120))
    const chunks: string[] = []
    handle.onOutput((chunk) => chunks.push(chunk))
    const exit = await new Promise<PlayerProcessExit>((resolve) => handle.onExit(resolve))

    expect(chunks.join('')).toContain('late')
    expect(exit.exitCode).toBe(0)
  })
})
