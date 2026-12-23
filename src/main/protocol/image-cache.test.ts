import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ImageCache, imageCacheKey } from './image-cache.js'

let rootDir: string

beforeEach(async () => {
  rootDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rivet-image-cache-'))
})

afterEach(async () => {
  await fs.promises.rm(rootDir, { recursive: true, force: true })
})

async function writeOriginal(cache: ImageCache, key: string, chunks: Uint8Array[]): Promise<void> {
  const writer = await cache.prepareOriginalWrite(key)
  for (const chunk of chunks) await writer.write(chunk)
  await writer.commit()
}

describe('imageCacheKey', () => {
  it('is stable and sensitive to every input', () => {
    const a = imageCacheKey('conn-1', '/photos/a.png', '100-200')
    expect(a).toBe(imageCacheKey('conn-1', '/photos/a.png', '100-200'))
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).not.toBe(imageCacheKey('conn-2', '/photos/a.png', '100-200'))
    expect(a).not.toBe(imageCacheKey('conn-1', '/photos/b.png', '100-200'))
    expect(a).not.toBe(imageCacheKey('conn-1', '/photos/a.png', '101-200'))
  })
})

describe('ImageCache originals', () => {
  it('writes chunks atomically and serves the original path on hit', async () => {
    const cache = new ImageCache(rootDir)
    const key = imageCacheKey('conn', '/a.png', '1-5')
    await writeOriginal(cache, key, [new Uint8Array([1, 2]), new Uint8Array([3, 4, 5])])

    const hit = await cache.findOriginal(key)
    expect(hit).toBeTruthy()
    expect(Array.from(await fs.promises.readFile(hit ?? ''))).toEqual([1, 2, 3, 4, 5])
    const leftovers = (await fs.promises.readdir(path.join(rootDir, 'originals'))).filter((name) =>
      name.endsWith('.tmp'),
    )
    expect(leftovers).toEqual([])
  })

  it('removes the temp file when aborted', async () => {
    const cache = new ImageCache(rootDir)
    const key = imageCacheKey('conn', '/a.png', '1-5')
    const writer = await cache.prepareOriginalWrite(key)
    await writer.write(new Uint8Array([1, 2, 3]))
    await writer.abort()

    expect(await cache.findOriginal(key)).toBeNull()
    expect(await fs.promises.readdir(path.join(rootDir, 'originals'))).toEqual([])
  })

  it('evicts least recently used entries and keeps the pinned entry', async () => {
    const cache = new ImageCache(rootDir, { maxBytes: 10 })
    const a = imageCacheKey('conn', '/a.png', '1-4')
    const b = imageCacheKey('conn', '/b.png', '1-4')
    const c = imageCacheKey('conn', '/c.png', '1-4')

    await writeOriginal(cache, a, [new Uint8Array(4)])
    await writeOriginal(cache, b, [new Uint8Array(4)])
    cache.setPinnedKey(a)
    await writeOriginal(cache, c, [new Uint8Array(4)])

    expect(await cache.findOriginal(a)).not.toBeNull()
    expect(await cache.findOriginal(c)).not.toBeNull()
    expect(await cache.findOriginal(b)).toBeNull()

    cache.setPinnedKey(null)
    const d = imageCacheKey('conn', '/d.png', '1-4')
    await writeOriginal(cache, d, [new Uint8Array(4)])
    expect(await cache.findOriginal(a)).toBeNull()
    expect(await cache.findOriginal(c)).not.toBeNull()
    expect(await cache.findOriginal(d)).not.toBeNull()
  })

  it('keeps a single oversize entry instead of deleting the active file', async () => {
    const cache = new ImageCache(rootDir, { maxBytes: 4 })
    const big = imageCacheKey('conn', '/big.png', '1-16')
    await writeOriginal(cache, big, [new Uint8Array(16)])

    expect(await cache.findOriginal(big)).not.toBeNull()
  })

  it('cleans stale temp files on initialize', async () => {
    await fs.promises.mkdir(path.join(rootDir, 'originals'), { recursive: true })
    await fs.promises.writeFile(path.join(rootDir, 'originals', '.stale.tmp'), 'x')
    const cache = new ImageCache(rootDir)
    await cache.initialize()

    expect(await fs.promises.readdir(path.join(rootDir, 'originals'))).toEqual([])
  })
})

describe('ImageCache thumbnails', () => {
  it('stores and reads thumbnail bytes through atomic rename', async () => {
    const cache = new ImageCache(rootDir)
    const key = imageCacheKey('conn', '/a.png', '1-3')
    expect(await cache.getThumbnail(key)).toBeNull()

    await cache.putThumbnail(key, new Uint8Array([9, 8, 7]))
    const thumb = await cache.getThumbnail(key)
    expect(thumb).toBeInstanceOf(Uint8Array)
    expect(Array.from(thumb ?? [])).toEqual([9, 8, 7])
    expect(await fs.promises.readdir(path.join(rootDir, 'thumbs'))).toEqual([`${key}.webp`])
  })

  it('counts thumbnails toward the shared LRU budget', async () => {
    const cache = new ImageCache(rootDir, { maxBytes: 12 })
    const original = imageCacheKey('conn', '/a.png', '1-8')
    const thumb1 = imageCacheKey('conn', '/b.png', '1-3')
    const thumb2 = imageCacheKey('conn', '/c.png', '1-3')
    await writeOriginal(cache, original, [new Uint8Array(8)])
    await cache.putThumbnail(thumb1, new Uint8Array(3))
    await cache.putThumbnail(thumb2, new Uint8Array(3))

    expect(await cache.findOriginal(original)).toBeNull()
    expect(await cache.getThumbnail(thumb1)).not.toBeNull()
    expect(await cache.getThumbnail(thumb2)).not.toBeNull()
  })
})
