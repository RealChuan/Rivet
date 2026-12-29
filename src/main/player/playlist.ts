import crypto from 'node:crypto'
import { readdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { PlayAddress } from './types.js'

export const PLAYER_PLAYLIST_PREFIX = 'rivet-player-'
export const PLAYER_PLAYLIST_SUFFIX = '.m3u'

/** 标准 M3U 列表；没有起始索引参数的播放器需把起始项移到首位。 */
export function buildM3uPlaylist(addresses: readonly PlayAddress[], startIndex: number): string {
  const start = addresses[startIndex]
  const ordered =
    start === undefined
      ? addresses
      : [start, ...addresses.filter((_address, index) => index !== startIndex)]
  return `${['#EXTM3U', ...ordered.map((address) => address.url)].join('\n')}\n`
}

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
