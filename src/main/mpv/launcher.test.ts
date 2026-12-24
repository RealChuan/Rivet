import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildMpvArgs, launchMpv } from './launcher.js'

describe('mpv launcher', () => {
  it('builds playlist arguments with extra args before the option block', () => {
    expect(buildMpvArgs(['--hwdec=auto-safe'], ['--tls-verify=no'], '/tmp/list.m3u', 2)).toEqual([
      '--hwdec=auto-safe',
      '--tls-verify=no',
      '--{',
      '--playlist=/tmp/list.m3u',
      '--load-unsafe-playlists',
      '--}',
      '--playlist-start=2',
    ])
  })

  it('launches a short-lived process and rejects a missing executable', async () => {
    const handle = await launchMpv(process.execPath, ['-e', 'process.exit(0)'])
    expect(typeof handle.onExit).toBe('function')

    await expect(launchMpv(join(tmpdir(), `rivet-missing-mpv-${Date.now()}`), [])).rejects.toThrow()
  })
})
