import crypto from 'node:crypto'
import { readdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const MPV_PLAYLIST_PREFIX = 'rivet-mpv-'
export const MPV_PLAYLIST_SUFFIX = '.m3u'

export function buildMpvPlaylist(urls: readonly string[]): string {
  if (urls.length === 0) return ''
  return `${urls.join('\n')}\n`
}

export async function writeMpvPlaylist(tempDir: string, urls: readonly string[]): Promise<string> {
  const filePath = path.join(
    tempDir,
    `${MPV_PLAYLIST_PREFIX}${crypto.randomUUID()}${MPV_PLAYLIST_SUFFIX}`,
  )
  await writeFile(filePath, buildMpvPlaylist(urls), { encoding: 'utf8', mode: 0o600 })
  return filePath
}

export async function removeMpvPlaylist(filePath: string): Promise<void> {
  await unlink(filePath).catch(() => undefined)
}

export async function cleanupMpvPlaylists(tempDir: string): Promise<void> {
  let names: string[]
  try {
    names = await readdir(tempDir)
  } catch {
    return
  }
  const targets = names.filter(
    (name) => name.startsWith(MPV_PLAYLIST_PREFIX) && name.endsWith(MPV_PLAYLIST_SUFFIX),
  )
  await Promise.all(targets.map((name) => removeMpvPlaylist(path.join(tempDir, name))))
}
