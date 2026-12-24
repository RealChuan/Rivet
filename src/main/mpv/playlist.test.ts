import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  MPV_PLAYLIST_PREFIX,
  MPV_PLAYLIST_SUFFIX,
  buildMpvPlaylist,
  cleanupMpvPlaylists,
  removeMpvPlaylist,
  writeMpvPlaylist,
} from './playlist.js'

describe('mpv playlist', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rivet-mpv-playlist-test-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('writes one URL per line into a generated temporary file', async () => {
    expect(buildMpvPlaylist(['https://a/1.mkv', 'sftp://b/2.mkv'])).toBe(
      'https://a/1.mkv\nsftp://b/2.mkv\n',
    )

    const filePath = await writeMpvPlaylist(dir, ['https://a/1.mkv', 'sftp://b/2.mkv'])
    expect(basename(filePath).startsWith(MPV_PLAYLIST_PREFIX)).toBe(true)
    expect(basename(filePath).endsWith(MPV_PLAYLIST_SUFFIX)).toBe(true)
    expect(await readFile(filePath, 'utf8')).toBe('https://a/1.mkv\nsftp://b/2.mkv\n')
  })

  it('cleans only generated playlist files', async () => {
    const playlist = await writeMpvPlaylist(dir, ['https://a/1.mkv'])
    await writeFile(join(dir, 'keep.txt'), 'x')

    await cleanupMpvPlaylists(dir)

    expect(await readdir(dir)).toEqual(['keep.txt'])
    await expect(removeMpvPlaylist(playlist)).resolves.toBeUndefined()
  })

  it('ignores missing files and directories during cleanup', async () => {
    await expect(removeMpvPlaylist(join(dir, 'missing.m3u'))).resolves.toBeUndefined()
    await expect(cleanupMpvPlaylists(join(dir, 'missing-dir'))).resolves.toBeUndefined()
  })
})
