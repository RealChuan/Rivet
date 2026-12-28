import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  PLAYER_PLAYLIST_PREFIX,
  PLAYER_PLAYLIST_SUFFIX,
  cleanupPlayerPlaylists,
  removePlayerPlaylist,
  writePlayerPlaylist,
} from './playlist.js'

describe('player playlist', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'rivet-player-playlist-test-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('writes the generated content into a temporary file with stable prefix and suffix', async () => {
    const content = '#EXTM3U\nhttps://a/1.mkv\n'
    const filePath = await writePlayerPlaylist(dir, content)
    expect(basename(filePath).startsWith(PLAYER_PLAYLIST_PREFIX)).toBe(true)
    expect(basename(filePath).endsWith(PLAYER_PLAYLIST_SUFFIX)).toBe(true)
    expect(await readFile(filePath, 'utf8')).toBe(content)
  })

  it('cleans only generated playlist files', async () => {
    const playlist = await writePlayerPlaylist(dir, '#EXTM3U\nhttps://a/1.mkv\n')
    await writeFile(join(dir, 'keep.txt'), 'x')

    await cleanupPlayerPlaylists(dir)

    expect(await readdir(dir)).toEqual(['keep.txt'])
    await expect(removePlayerPlaylist(playlist)).resolves.toBeUndefined()
  })

  it('ignores missing files and directories during cleanup', async () => {
    await expect(removePlayerPlaylist(join(dir, 'missing.m3u'))).resolves.toBeUndefined()
    await expect(cleanupPlayerPlaylists(join(dir, 'missing-dir'))).resolves.toBeUndefined()
  })
})
