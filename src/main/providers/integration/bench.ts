import { createHash } from 'node:crypto'
import { expect } from 'vitest'
import type { FileProvider } from '../types.js'
import { env, envBoolean } from './support.js'

/**
 * 各协议真实链路吞吐基准的共享实现。
 *
 * 速度口径与主进程 ProgressAggregator 一致：取最近 3s 的字节增量除以跨度；
 * 传输本身不足 3s 时，窗口退化为整段。分块也沿用执行器的 64KB。
 */
export const SPEED_WINDOW_MS = 3000
const CHUNK_BYTES = 64 * 1024

export const BENCH_ENABLED = envBoolean('RIVET_BENCH', false)
export const BENCH_TIMEOUT_MS = 300_000

const SIZE_MB = Number(env('RIVET_BENCH_SIZE_MB', '32'))
const MIN_MBPS = Number(env('RIVET_BENCH_MIN_MBPS', '0'))
/** 只跑部分协议：RIVET_BENCH_PROTOCOLS=sftp,webdav。 */
const PROTOCOLS = new Set(
  env('RIVET_BENCH_PROTOCOLS', 'sftp,webdav,s3,smb')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
)

export function protocolSelected(name: string): boolean {
  return PROTOCOLS.has(name)
}

export interface Sample {
  /** 相对本次测量开始的毫秒数。 */
  at: number
  bytes: number
}

interface Speed {
  bytes: number
  seconds: number
  /** 整段平均，MB/s。 */
  average: number
  /** 最近 3s 窗口，MB/s。 */
  windowed: number
}

let payloadCache: Buffer | undefined

function payload(): Buffer {
  if (payloadCache !== undefined) return payloadCache
  if (!Number.isFinite(SIZE_MB) || SIZE_MB <= 0) {
    throw new Error(`RIVET_BENCH_SIZE_MB 必须是正数，当前为 ${String(SIZE_MB)}`)
  }

  const bytes = Math.round(SIZE_MB * 1024 * 1024)
  const buffer = Buffer.allocUnsafe(bytes)
  let state = 0x1234_5678
  for (let offset = 0; offset + 4 <= bytes; offset += 4) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    buffer.writeUInt32LE(state, offset)
  }
  payloadCache = buffer
  return buffer
}

/** 与 ProgressAggregator 的 trim 同语义：头部取「再往后一格就短于窗口」的那一帧。 */
export function windowedMbps(samples: Sample[], windowMs = SPEED_WINDOW_MS): number {
  const last = samples[samples.length - 1]
  const first = samples[0]
  if (last === undefined || first === undefined) return 0

  let head = first
  for (let index = samples.length - 1; index >= 0; index -= 1) {
    const candidate = samples[index]
    if (candidate !== undefined && last.at - candidate.at >= windowMs) {
      head = candidate
      break
    }
  }

  const span = (last.at - head.at) / 1000
  if (span <= 0) return 0
  return (last.bytes - head.bytes) / 1024 / 1024 / span
}

async function measureUpload(
  provider: FileProvider,
  remotePath: string,
  data: Buffer,
): Promise<Speed> {
  const handle = await provider.openWrite(remotePath, { overwrite: true })
  const writer = handle.stream.getWriter()
  const started = performance.now()
  const samples: Sample[] = [{ at: 0, bytes: 0 }]
  let written = 0

  try {
    for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
      const chunk = data.subarray(offset, Math.min(offset + CHUNK_BYTES, data.length))
      await writer.write(chunk)
      written += chunk.byteLength
      samples.push({ at: performance.now() - started, bytes: written })
    }
    await writer.close()
    await handle.commit()
  } catch (error) {
    await handle.abort()
    throw error
  }

  // 时间取到最后一块数据落地为止，close/commit 的收尾不计入吞吐。
  const seconds = (samples[samples.length - 1]?.at ?? 0) / 1000
  return {
    bytes: written,
    seconds,
    average: written / 1024 / 1024 / seconds,
    windowed: windowedMbps(samples),
  }
}

async function measureDownload(
  provider: FileProvider,
  remotePath: string,
): Promise<Speed & { hash: string }> {
  const handle = await provider.openRead(remotePath, {})
  const reader = handle.stream.getReader()
  const hash = createHash('sha256')
  const started = performance.now()
  const samples: Sample[] = [{ at: 0, bytes: 0 }]
  let bytes = 0

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      hash.update(value)
      samples.push({ at: performance.now() - started, bytes })
    }
  } finally {
    await handle.close()
  }

  const seconds = (samples[samples.length - 1]?.at ?? 0) / 1000
  return {
    bytes,
    seconds,
    average: bytes / 1024 / 1024 / seconds,
    windowed: windowedMbps(samples),
    hash: hash.digest('hex'),
  }
}

function report(name: string, direction: string, speed: Speed): void {
  process.stdout.write(
    `[${name}] ${direction.padEnd(8)} ${(speed.bytes / 1024 / 1024).toFixed(1).padStart(7)} MB ` +
      `${speed.seconds.toFixed(2).padStart(6)} s  ` +
      `avg ${speed.average.toFixed(2).padStart(7)} MB/s  ` +
      `win3s ${speed.windowed.toFixed(2).padStart(7)} MB/s\n`,
  )
}

export async function runProtocolBench(
  name: string,
  provider: FileProvider,
  workspace: string,
): Promise<void> {
  const data = payload()
  const remotePath = `${workspace}/bench.bin`

  const upload = await measureUpload(provider, remotePath, data)
  report(name, 'upload', upload)

  const download = await measureDownload(provider, remotePath)
  report(name, 'download', download)

  expect(download.bytes).toBe(data.length)
  expect(download.hash).toBe(createHash('sha256').update(data).digest('hex'))

  if (Number.isFinite(MIN_MBPS) && MIN_MBPS > 0) {
    expect(upload.average).toBeGreaterThan(MIN_MBPS)
    expect(download.average).toBeGreaterThan(MIN_MBPS)
  }
}
