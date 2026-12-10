import type { DiskUsage, LoadAverage, MemoryUsage, SwapUsage } from '@shared/types/system-info.js'
import type { SftpStatVfs } from './connection-types.js'

/**
 * 一次 exec 收齐所有只读信息，避免每条命令一次通道往返。
 * 全部走 POSIX sh；`/proc` 缺失时退回 `uname` / `sysctl`（macOS、BSD）。
 * `sleep 1` 用来采样两次 `/proc/stat`，得到实时 CPU 使用率。
 */
export const SYSTEM_INFO_SCRIPT = [
  "printf '@@os\\n'",
  "sed -n 's/^PRETTY_NAME=//p' /etc/os-release 2>/dev/null",
  "printf '@@uname\\n'",
  'uname -s 2>/dev/null',
  'uname -r 2>/dev/null',
  'uname -m 2>/dev/null',
  'uname -n 2>/dev/null',
  "printf '@@virt\\n'",
  'systemd-detect-virt 2>/dev/null || true',
  "printf '@@ips\\n'",
  "if command -v ip >/dev/null 2>&1; then ip -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1; elif command -v ifconfig >/dev/null 2>&1; then ifconfig 2>/dev/null | sed -n 's/.*inet \\(addr:\\)\\{0,1\\}\\([0-9.]*\\).*/\\2/p'; else hostname -I 2>/dev/null | tr ' ' '\\n'; fi",
  "printf '@@uptime\\n'",
  "if [ -r /proc/uptime ]; then cut -d' ' -f1 /proc/uptime; else sysctl -n kern.boottime 2>/dev/null; fi",
  "printf '@@now\\n'",
  'date +%s 2>/dev/null',
  "printf '@@load\\n'",
  "if [ -r /proc/loadavg ]; then cut -d' ' -f1-3 /proc/loadavg; else sysctl -n vm.loadavg 2>/dev/null; fi",
  "printf '@@cpu\\n'",
  "getconf _NPROCESSORS_ONLN 2>/dev/null || grep -c '^processor' /proc/cpuinfo 2>/dev/null",
  "printf '@@cpumodel\\n'",
  "sed -n 's/^model name[[:space:]]*: //p' /proc/cpuinfo 2>/dev/null | head -n 1",
  "printf '@@mem\\n'",
  "if [ -r /proc/meminfo ]; then sed -n '/^MemTotal:/p;/^MemAvailable:/p;/^MemFree:/p;/^SwapTotal:/p;/^SwapFree:/p' /proc/meminfo; fi",
  "printf '@@cpustat\\n'",
  "sed -n '1p' /proc/stat 2>/dev/null",
  'sleep 1',
  "sed -n '1p' /proc/stat 2>/dev/null",
].join('\n')

export interface SystemInfoDetails {
  os?: string
  hostname?: string
  kernel?: string
  arch?: string
  virtualization?: string
  ips?: string[]
  cpuModel?: string
  cpuUsagePercent?: number
  uptimeSeconds?: number
  cpuCount?: number
  load?: LoadAverage
  memory?: MemoryUsage
  swap?: SwapUsage
}

const VIRTUALIZATION_NAMES: Record<string, string> = {
  kvm: 'KVM',
  vmware: 'VMware',
  microsoft: 'Hyper-V',
  oracle: 'Oracle VM',
  virtualbox: 'VirtualBox',
  xen: 'Xen',
  parallels: 'Parallels',
  bhyve: 'bhyve',
  openvz: 'OpenVZ',
  lxc: 'LXC',
  'systemd-nspawn': 'systemd-nspawn',
  docker: 'Docker',
  podman: 'Podman',
  wsl: 'WSL',
}

function splitSections(stdout: string): Map<string, string[]> {
  const sections = new Map<string, string[]>()
  let current: string[] | undefined

  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith('@@')) {
      current = []
      sections.set(line.slice(2).trim(), current)
      continue
    }
    current?.push(line)
  }

  return sections
}

function firstLine(lines: string[] | undefined): string | undefined {
  if (!lines) return undefined
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.length > 0) return trimmed
  }
  return undefined
}

function lineAt(lines: string[] | undefined, index: number): string | undefined {
  const value = lines?.[index]?.trim()
  return value !== undefined && value.length > 0 ? value : undefined
}

function toNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function parseUptime(lines: string[] | undefined, now: number | undefined): number | undefined {
  const direct = toNumber(firstLine(lines))
  if (direct !== undefined) return Math.max(0, Math.round(direct))

  // macOS / BSD：sysctl 给的是开机时间戳，需要和 date +%s 相减。
  const boot = /sec\s*=\s*(\d+)/.exec(lines?.join(' ') ?? '')
  const bootSeconds = boot?.[1] !== undefined ? toNumber(boot[1]) : undefined
  if (bootSeconds === undefined || now === undefined) return undefined
  return Math.max(0, Math.round(now - bootSeconds))
}

function parseLoad(lines: string[] | undefined): LoadAverage | undefined {
  const values = (lines?.join(' ') ?? '').match(/\d+(?:\.\d+)?/g)
  const one = values?.[0] !== undefined ? toNumber(values[0]) : undefined
  const five = values?.[1] !== undefined ? toNumber(values[1]) : undefined
  const fifteen = values?.[2] !== undefined ? toNumber(values[2]) : undefined
  if (one === undefined || five === undefined || fifteen === undefined) return undefined
  return { one, five, fifteen }
}

function parseMemory(lines: string[] | undefined): MemoryUsage | undefined {
  let totalKb: number | undefined
  let availableKb: number | undefined
  let freeKb: number | undefined

  for (const line of lines ?? []) {
    const match = /^Mem(Total|Available|Free):\s+(\d+)\s+kB/i.exec(line.trim())
    if (!match) continue
    const value = toNumber(match[2])
    if (match[1] === 'Total') totalKb = value
    else if (match[1] === 'Available') availableKb = value
    else if (match[1] === 'Free') freeKb = value
  }

  const available = availableKb ?? freeKb
  if (totalKb === undefined || available === undefined || totalKb <= 0) return undefined
  return { totalBytes: totalKb * 1024, availableBytes: available * 1024 }
}

function parseSwap(lines: string[] | undefined): SwapUsage | undefined {
  let totalKb: number | undefined
  let freeKb: number | undefined

  for (const line of lines ?? []) {
    const match = /^Swap(Total|Free):\s+(\d+)\s+kB/i.exec(line.trim())
    if (!match) continue
    const value = toNumber(match[2])
    if (match[1] === 'Total') totalKb = value
    else if (match[1] === 'Free') freeKb = value
  }

  if (totalKb === undefined || totalKb <= 0) return undefined
  return {
    totalBytes: totalKb * 1024,
    freeBytes: Math.min(freeKb ?? 0, totalKb) * 1024,
  }
}

function parseVirtualization(value: string | undefined): string | undefined {
  const key = value?.trim().toLowerCase()
  if (key === undefined || key.length === 0 || key === 'none') return undefined
  return VIRTUALIZATION_NAMES[key] ?? value
}

function isLoopbackAddress(value: string): boolean {
  return (
    value === '::1' ||
    value === '0:0:0:0:0:0:0:1' ||
    value.startsWith('127.') ||
    value.startsWith('::ffff:127.')
  )
}

function parseIps(lines: string[] | undefined): string[] | undefined {
  const addresses = (lines ?? [])
    .map((line) => line.trim().split('%')[0] ?? '')
    .filter((line) => line.length > 0 && !isLoopbackAddress(line))
  if (addresses.length === 0) return undefined
  return [...new Set(addresses)]
}

function parseCpuStat(line: string | undefined): { total: number; idle: number } | undefined {
  const parts = line?.trim().split(/\s+/) ?? []
  if (parts[0] !== 'cpu') return undefined

  // 只取前 8 个字段：guest / guest_nice 已包含在 user / nice 里，重复相加会虚高。
  const values = parts.slice(1, 9).map(Number)
  if (values.length < 4 || values.some((value) => !Number.isFinite(value))) return undefined

  const total = values.reduce((sum, value) => sum + value, 0)
  const idle = (values[3] ?? 0) + (values[4] ?? 0)
  return total > 0 ? { total, idle } : undefined
}

function parseCpuUsage(lines: string[] | undefined): number | undefined {
  const statLines = (lines ?? []).map((line) => line.trim()).filter((line) => line.length > 0)
  if (statLines.length < 2) return undefined

  const first = parseCpuStat(statLines[0])
  const second = parseCpuStat(statLines[1])
  if (!first || !second) return undefined

  const totalDelta = second.total - first.total
  const idleDelta = second.idle - first.idle
  if (totalDelta <= 0) return undefined

  const usage = (1 - idleDelta / totalDelta) * 100
  return Math.min(100, Math.max(0, Math.round(usage * 10) / 10))
}

/** 把 exec 输出解析成结构化字段；没有任何字段说明命令没有真正执行（例如 SFTP-only）。 */
export function parseSystemInfo(stdout: string): SystemInfoDetails {
  const sections = splitSections(stdout)
  const uname = sections.get('uname')
  const system = lineAt(uname, 0)
  const kernel = lineAt(uname, 1)
  const arch = lineAt(uname, 2)
  const hostname = lineAt(uname, 3)
  const osLine = firstLine(sections.get('os'))
  const os = osLine?.replace(/^"(.*)"$/, '$1')
  const now = toNumber(firstLine(sections.get('now')))
  const uptimeSeconds = parseUptime(sections.get('uptime'), now)
  const cpuCount = toNumber(firstLine(sections.get('cpu')))
  const cpuModel = firstLine(sections.get('cpumodel'))
  const cpuUsagePercent = parseCpuUsage(sections.get('cpustat'))
  const load = parseLoad(sections.get('load'))
  const memory = parseMemory(sections.get('mem'))
  const swap = parseSwap(sections.get('mem'))
  const virtualization = parseVirtualization(firstLine(sections.get('virt')))
  const ips = parseIps(sections.get('ips'))

  const details: SystemInfoDetails = {}
  const resolvedOs = os !== undefined && os.length > 0 ? os : system
  if (resolvedOs !== undefined) details.os = resolvedOs
  if (hostname !== undefined) details.hostname = hostname
  if (kernel !== undefined) details.kernel = kernel
  if (arch !== undefined) details.arch = arch
  if (virtualization !== undefined) details.virtualization = virtualization
  if (ips !== undefined) details.ips = ips
  if (cpuModel !== undefined) details.cpuModel = cpuModel
  if (cpuUsagePercent !== undefined) details.cpuUsagePercent = cpuUsagePercent
  if (uptimeSeconds !== undefined) details.uptimeSeconds = uptimeSeconds
  if (cpuCount !== undefined && Number.isInteger(cpuCount) && cpuCount > 0) {
    details.cpuCount = cpuCount
  }
  if (load !== undefined) details.load = load
  if (memory !== undefined) details.memory = memory
  if (swap !== undefined) details.swap = swap
  return details
}

/** statvfs 块换算成字节；数据不可信时返回 undefined。 */
export function toDiskUsage(info: SftpStatVfs | null): DiskUsage | undefined {
  if (!info) return undefined

  const unit = info.fragmentSize > 0 ? info.fragmentSize : info.blockSize
  const usedBytes = unit * (info.blocks - info.freeBlocks)
  const freeBytes = unit * info.availableBlocks
  if (!Number.isFinite(usedBytes) || !Number.isFinite(freeBytes)) return undefined
  if (usedBytes < 0 || freeBytes < 0 || usedBytes + freeBytes === 0) return undefined
  return { usedBytes, freeBytes }
}
