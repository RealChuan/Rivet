import type { Readable, Writable } from 'node:stream'
import fs from 'node:fs'
import type { LocalFileInfo } from '@shared/types/index.js'
import { FILE_TYPE } from '@shared/constants/index.js'
import { createReadAheadSource, type LocalReadHandle } from './read-ahead.js'

export interface LocalFsStat {
  size: number
  isDirectory: boolean
}

/** 执行器需要的最小本地文件系统面，测试可注入内存实现。 */
export interface LocalFs {
  stat(path: string): Promise<LocalFsStat>
  mkdir(path: string): Promise<void>
  readdir(path: string): Promise<LocalFileInfo[]>
  rename(from: string, to: string): Promise<void>
  rm(path: string): Promise<void>
  unlink(path: string): Promise<void>
  /** `start` 用于断点续传：跳过已下好的字节。 */
  createReadStream(path: string, options?: { start?: number; readAhead?: boolean }): Readable
  /** `append` 为真时接着写已有文件，而不是截断重来。 */
  createWriteStream(path: string, options?: { append?: boolean }): Writable
}

async function openLocalRead(path: string): Promise<LocalReadHandle> {
  const file = await fs.promises.open(path, 'r')
  let closed = false
  return {
    read: async (buffer, offset, length, position) => {
      const { bytesRead } = await file.read(buffer, offset, length, position)
      return bytesRead
    },
    close: async () => {
      if (closed) return
      closed = true
      await file.close()
    },
  }
}

export const nodeLocalFs: LocalFs = {
  stat: async (path) => {
    const stat = await fs.promises.stat(path)
    return { size: stat.size, isDirectory: stat.isDirectory() }
  },

  mkdir: async (path) => {
    await fs.promises.mkdir(path, { recursive: true })
  },

  readdir: async (path) => {
    const entries = await fs.promises.readdir(path, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isFile() || entry.isDirectory())
      .map((entry) => ({
        name: entry.name,
        size: 0,
        type: entry.isDirectory() ? FILE_TYPE.DIRECTORY : FILE_TYPE.FILE,
      }))
  },

  rename: (from, to) => fs.promises.rename(from, to),

  rm: async (path) => {
    await fs.promises.rm(path, { recursive: true, force: true })
  },

  unlink: async (path) => {
    await fs.promises.unlink(path)
  },

  /**
   * 上传源。`readAhead` 只给逐块往返的协议（SFTP）用：
   * HTTP/SMB 的 sink 由各自流控/套接字决定，本地并发预读只会多占内存和 syscall。
   */
  createReadStream: (path, options) => {
    const start = options?.start
    if (options?.readAhead === true) {
      return createReadAheadSource(() => openLocalRead(path), start === undefined ? {} : { start })
    }
    return fs.createReadStream(path, start === undefined ? {} : { start })
  },
  createWriteStream: (path, options) =>
    fs.createWriteStream(path, { flags: options?.append === true ? 'a' : 'w' }),
}
