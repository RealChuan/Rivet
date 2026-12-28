import crypto from 'node:crypto'
import { readdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const PLAYER_PLAYLIST_PREFIX = 'rivet-player-'
export const PLAYER_PLAYLIST_SUFFIX = '.m3u'

export async function writePlayerPlaylist(tempDir: string, content: string): Promise<string> {
  const filePath = path.join(
    tempDir,
    `${PLAYER_PLAYLIST_PREFIX}${crypto.randomUUID()}${PLAYER_PLAYLIST_SUFFIX}`,
  )
  await writeFile(filePath, content, { encoding: 'utf8', mode: 0o600 })
  return filePath
}

export async function removePlayerPlaylist(filePath: string): Promise<void> {
  await unlink(filePath).catch(() => undefined)
}

export async function cleanupPlayerPlaylists(tempDir: string): Promise<void> {
  let names: string[]
  try {
    names = await readdir(tempDir)
  } catch {
    return
  }
  const targets = names.filter(
    (name) => name.startsWith(PLAYER_PLAYLIST_PREFIX) && name.endsWith(PLAYER_PLAYLIST_SUFFIX),
  )
  await Promise.all(targets.map((name) => removePlayerPlaylist(path.join(tempDir, name))))
}
