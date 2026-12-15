import type {
  DiskInterface,
  DiskKind,
  DiskStorage,
  DiskUsage,
  LoadAverage,
  MemoryUsage,
  SwapUsage,
} from '@shared/types/system-info.js'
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
  "printf '@@mounts\\n'",
  'if command -v timeout >/dev/null 2>&1; then timeout 3 df -P -k 2>/dev/null; else df -P -k 2>/dev/null; fi',
  "printf '@@mountinfo\\n'",
  'if [ -r /proc/mounts ]; then awk \'{print $2 "\\t" $3 "\\t" $4}\' /proc/mounts 2>/dev/null; fi',
  "printf '@@disks\\n'",
  'if command -v lsblk >/dev/null 2>&1; then lsblk -dn -P -o NAME,ROTA,TRAN,MODEL,SERIAL 2>/dev/null; else for d in /sys/block/*; do n=${d##*/}; case "$n" in loop*|ram*|sr*|fd*) continue ;; esac; [ -r "$d/queue/rotational" ] || continue; printf \'%s\\t%s\\t%s\\t%s\\n\' "$n" "$(cat "$d/queue/rotational" 2>/dev/null)" "$(cat "$d/device/model" 2>/dev/null)" "$(cat "$d/device/serial" 2>/dev/null)"; done; fi',
  "printf '@@zpools\\n'",
  'for z in zpool /sbin/zpool /usr/sbin/zpool /usr/local/sbin/zpool; do if command -v "$z" >/dev/null 2>&1; then "$z" status -P 2>/dev/null; break; fi; done',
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
  storages?: DiskStorage[]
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

/** 最多回传的存储单元数量；容器里 `df` 常列出几十条，超出只会淹没真实磁盘。 */
const MAX_DISK_STORAGES = 24

/** 不是用户可写空间的伪文件系统，按 fstype 过滤。 */
const PSEUDO_FILESYSTEMS: ReadonlySet<string> = new Set([
  'proc',
  'sysfs',
  'devtmpfs',
  'devpts',
  'tmpfs',
  'cgroup',
  'cgroup2',
  'securityfs',
  'debugfs',
  'tracefs',
  'pstore',
  'bpf',
  'mqueue',
  'hugetlbfs',
  'configfs',
  'fusectl',
  'binfmt_misc',
  'nsfs',
  'autofs',
  'ramfs',
  'squashfs',
  'efivarfs',
  'devfs',
  'none',
])

/** macOS/BSD 没有 /proc/mounts 时按设备名兜底过滤。 */
const PSEUDO_DEVICES: ReadonlySet<string> = new Set([
  'none',
  'udev',
  'shm',
  'map',
  'devfs',
  'procfs',
  'sysfs',
  'proc',
])

const DISK_INTERFACES: Record<string, DiskInterface> = {
  nvme: 'nvme',
  sata: 'sata',
  ata: 'sata',
  sas: 'sas',
  usb: 'usb',
  virtio: 'virtio',
  mmc: 'mmc',
}

interface MountMeta {
  readonly fsType: string
  readonly readOnly: boolean
}

interface RawMountRow {
  readonly device: string
  readonly mountPoint: string
  readonly totalBytes: number
  readonly usedBytes: number
  readonly freeBytes: number
}

interface DiskHardware {
  readonly model?: string
  readonly kind?: DiskKind
  readonly interface?: DiskInterface
  readonly serial?: string
}

interface ParsedMount {
  readonly mountPoint: string
  readonly device: string
  readonly totalBytes: number
  readonly usedBytes: number
  readonly freeBytes: number
  readonly fsType?: string
  readonly readOnly?: boolean
  readonly hardware: DiskHardware
}

interface StorageGroupKey {
  readonly id: string
  readonly name: string
  /** ZFS 池内各数据集共用可用空间，只有 used 是各自的。 */
  readonly sharedPool: boolean
}

/** `df`/`/proc/mounts` 把空格、制表符等转义成八进制，解析前还原。 */
function unescapeProcField(value: string): string {
  return value.replace(/\\(040|011|012|134)/g, (_match, code: string) =>
    String.fromCharCode(Number.parseInt(code, 8)),
  )
}

function parseDf(lines: string[] | undefined): RawMountRow[] {
  const rows: RawMountRow[] = []

  for (const line of lines ?? []) {
    const trimmed = line.trim()
    if (trimmed.length === 0) continue

    const parts = trimmed.split(/\s+/)
    // Filesystem 1024-blocks Used Available Capacity Mounted on
    if (parts.length < 6 || parts[0] === 'Filesystem') continue

    const total = toNumber(parts[1])
    const used = toNumber(parts[2])
    const free = toNumber(parts[3])
    if (total === undefined || used === undefined || free === undefined) continue

    rows.push({
      device: unescapeProcField(parts[0] ?? ''),
      // `-P` 保证一条一行；挂载点里的空格已被转义，剩余字段拼回去更稳妥。
      mountPoint: unescapeProcField(parts.slice(5).join(' ')),
      totalBytes: total * 1024,
      usedBytes: used * 1024,
      freeBytes: free * 1024,
    })
  }

  return rows
}

function parseMountInfo(lines: string[] | undefined): Map<string, MountMeta> {
  const metas = new Map<string, MountMeta>()

  for (const line of lines ?? []) {
    const [mountPoint, fsType, options] = line.split('\t')
    if (mountPoint === undefined || fsType === undefined) continue

    const key = unescapeProcField(mountPoint)
    if (key === '' || metas.has(key)) continue
    metas.set(key, { fsType, readOnly: (options ?? '').split(',').includes('ro') })
  }

  return metas
}

function toDiskKind(rotational: string | undefined): DiskKind | undefined {
  if (rotational === '0') return 'ssd'
  if (rotational === '1') return 'hdd'
  return undefined
}

function toDiskInterface(transport: string | undefined): DiskInterface | undefined {
  const key = transport?.trim().toLowerCase()
  if (key === undefined || key.length === 0) return undefined
  return DISK_INTERFACES[key] ?? 'other'
}

function toHardware(
  rotational: string | undefined,
  transport: string | undefined,
  model: string | undefined,
  serial: string | undefined,
): DiskHardware {
  const iface = toDiskInterface(transport)
  const rotationalKind = toDiskKind(rotational)
  // rotational=0 可以信任为 SSD；=1 在 virtio 等虚拟总线上是内核默认值，
  // 只有物理总线才敢标成 HDD，否则宁可不显示。
  const kind =
    rotationalKind === 'hdd' && !(iface === 'sata' || iface === 'sas' || iface === 'usb')
      ? undefined
      : rotationalKind
  const modelName = model?.trim()
  const serialNumber = serial?.trim()

  return {
    ...(modelName !== undefined && modelName.length > 0 ? { model: modelName } : {}),
    ...(kind !== undefined ? { kind } : {}),
    ...(iface !== undefined ? { interface: iface } : {}),
    ...(serialNumber !== undefined && serialNumber.length > 0 ? { serial: serialNumber } : {}),
  }
}

/** 回环、内存盘、光驱等不是用户要看的「硬盘」。 */
function isSyntheticBlockDevice(name: string): boolean {
  return /^(loop|ram|sr|fd)\d*$/.test(name)
}

function parseLsblkLine(line: string): { name: string; hardware: DiskHardware } | undefined {
  const fields = new Map<string, string>()
  for (const match of line.matchAll(/([A-Z_]+)="([^"]*)"/g)) {
    const key = match[1]
    const value = match[2]
    if (key !== undefined && value !== undefined) fields.set(key, value)
  }

  const name = fields.get('NAME')?.trim()
  if (name === undefined || name === '') return undefined

  return {
    name,
    hardware: toHardware(
      fields.get('ROTA'),
      fields.get('TRAN'),
      fields.get('MODEL'),
      fields.get('SERIAL'),
    ),
  }
}

/** 优先读 `lsblk -P`；没有 lsblk 时退回 sysfs 的制表符格式。 */
function parseDisks(lines: string[] | undefined): Map<string, DiskHardware> {
  const disks = new Map<string, DiskHardware>()

  for (const line of lines ?? []) {
    const trimmed = line.trim()
    if (trimmed.length === 0) continue

    if (trimmed.includes('NAME="')) {
      const parsed = parseLsblkLine(trimmed)
      if (parsed && !isSyntheticBlockDevice(parsed.name)) {
        disks.set(parsed.name, parsed.hardware)
      }
      continue
    }

    const [name, rotational, model, serial] = trimmed.split('\t')
    if (name === undefined || name === '') continue
    const diskName = name.trim()
    if (isSyntheticBlockDevice(diskName)) continue
    disks.set(diskName, toHardware(rotational, undefined, model, serial))
  }

  return disks
}

function parseZpoolDevices(lines: string[] | undefined): Map<string, string[]> {
  const devicesByPool = new Map<string, string[]>()
  let currentPool: string | undefined
  let inConfig = false

  for (const rawLine of lines ?? []) {
    const trimmed = rawLine.trim()
    const poolMatch = /^pool:\s*(\S+)/.exec(trimmed)
    if (poolMatch?.[1] !== undefined) {
      currentPool = poolMatch[1]
      inConfig = false
      continue
    }
    if (currentPool === undefined || trimmed.length === 0) continue
    if (/^NAME\s+STATE\s+READ\s+WRITE\s+CKSUM$/.test(trimmed)) {
      inConfig = true
      continue
    }
    if (/^[a-z]+:/.test(trimmed)) {
      inConfig = false
      continue
    }
    if (!inConfig) continue

    const device = /^\s*(\/dev\/\S+)\s+/.exec(rawLine)?.[1]
    if (device === undefined) continue
    const disk = baseDiskName(device)
    if (disk === undefined) continue

    const existing = devicesByPool.get(currentPool)
    if (existing !== undefined) {
      if (!existing.includes(disk)) existing.push(disk)
    } else {
      devicesByPool.set(currentPool, [disk])
    }
  }

  return devicesByPool
}

/** `/dev/nvme0n1p2` → `nvme0n1`，`/dev/sda1` → `sda`，其它（LVM、网络盘）不关联。 */
function baseDiskName(device: string): string | undefined {
  const name = /^\/dev\/(.+)$/.exec(device)?.[1]
  if (name === undefined || name.startsWith('mapper/')) return undefined

  const nvme = /^(nvme\d+n\d+)/.exec(name)
  if (nvme?.[1] !== undefined) return nvme[1]
  const mmc = /^(mmcblk\d+)/.exec(name)
  if (mmc?.[1] !== undefined) return mmc[1]
  return name.replace(/\d+$/, '')
}

function isPseudoDevice(device: string): boolean {
  if (device === '') return true
  if (PSEUDO_DEVICES.has(device)) return true
  return device.startsWith('map ')
}

/** 共享底层容量的挂载点标识；ZFS 按池合并，其余按相同块设备合并。 */
function storageGroupOf(mount: ParsedMount): StorageGroupKey | undefined {
  if (mount.fsType === 'zfs') {
    const pool = mount.device.split('/')[0]?.trim()
    if (pool !== undefined && pool.length > 0) {
      return { id: `zfs:${pool}`, name: pool, sharedPool: true }
    }
  }
  if (mount.device.startsWith('/dev/')) {
    return { id: `dev:${mount.device}`, name: mount.device, sharedPool: false }
  }
  return undefined
}

function physicalDisksOf(
  group: StorageGroupKey,
  mounts: readonly ParsedMount[],
  disks: ReadonlyMap<string, DiskHardware>,
  zpoolDevices: ReadonlyMap<string, readonly string[]>,
): readonly string[] | undefined {
  if (group.sharedPool) {
    const poolDisks = zpoolDevices.get(group.name)
    return poolDisks !== undefined && poolDisks.length > 0 ? poolDisks : undefined
  }

  const names: string[] = []
  for (const mount of mounts) {
    const base = baseDiskName(mount.device)
    if (base === undefined || !disks.has(base) || names.includes(base)) continue
    names.push(base)
  }
  return names.length > 0 ? names : undefined
}

function toDiskStorage(
  group: StorageGroupKey,
  mounts: readonly ParsedMount[],
  disks: ReadonlyMap<string, DiskHardware>,
  zpoolDevices: ReadonlyMap<string, readonly string[]>,
): DiskStorage {
  let fsType: string | undefined
  let kind: DiskKind | undefined
  let iface: DiskInterface | undefined
  let model: string | undefined
  let serial: string | undefined

  for (const mount of mounts) {
    fsType ??= mount.fsType
    kind ??= mount.hardware.kind
    iface ??= mount.hardware.interface
    model ??= mount.hardware.model
    serial ??= mount.hardware.serial
  }

  let usedBytes = 0
  let totalBytes = 0
  let freeBytes = 0

  if (group.sharedPool) {
    // 同一数据集挂了多个路径时只计一次，避免把它的已用量重复累加。
    const datasetUsed = new Map<string, number>()
    for (const mount of mounts) {
      datasetUsed.set(mount.device, Math.max(datasetUsed.get(mount.device) ?? 0, mount.usedBytes))
      freeBytes = Math.max(freeBytes, mount.freeBytes)
    }
    for (const used of datasetUsed.values()) usedBytes += used
    totalBytes = usedBytes + freeBytes
  } else {
    for (const mount of mounts) {
      totalBytes = Math.max(totalBytes, mount.totalBytes)
      usedBytes = Math.max(usedBytes, mount.usedBytes)
      freeBytes = Math.max(freeBytes, mount.freeBytes)
    }
  }

  const physicalDisks = physicalDisksOf(group, mounts, disks, zpoolDevices)

  return {
    id: group.id,
    name: group.name,
    ...(fsType !== undefined ? { fsType } : {}),
    totalBytes,
    usedBytes,
    freeBytes,
    ...(model !== undefined ? { model } : {}),
    ...(kind !== undefined ? { kind } : {}),
    ...(iface !== undefined ? { interface: iface } : {}),
    ...(serial !== undefined ? { serial } : {}),
    ...(physicalDisks !== undefined ? { physicalDisks } : {}),
    mounts: mounts.map((mount) => ({
      mountPoint: mount.mountPoint,
      device: mount.device,
      usedBytes: mount.usedBytes,
      ...(mount.readOnly === true ? { readOnly: true } : {}),
    })),
  }
}

const DISK_NAME_COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function storagePrimaryDisk(storage: DiskStorage): string | undefined {
  const disks = storage.physicalDisks
  if (disks === undefined || disks.length === 0) return undefined
  return [...disks].sort(DISK_NAME_COLLATOR.compare)[0]
}

function storageHasRootMount(storage: DiskStorage): boolean {
  return storage.mounts.some((mount) => mount.mountPoint === '/')
}

/**
 * 排序第一原则是同一块物理盘的分区保持相邻：系统盘（含 `/`）的存储单元排在最前，
 * 其余物理盘按盘名排序；无法可靠关联物理盘的存储单元放在最后，组内保持原有顺序。
 */
function sortStorages(storages: readonly DiskStorage[]): DiskStorage[] {
  const rootStorage = storages.find(storageHasRootMount)
  const rootDisk = rootStorage !== undefined ? storagePrimaryDisk(rootStorage) : undefined

  return storages
    .map((storage, index) => ({
      storage,
      index,
      disk: storagePrimaryDisk(storage),
      hasRoot: storage === rootStorage,
    }))
    .sort((a, b) => {
      if (a.hasRoot !== b.hasRoot) return a.hasRoot ? -1 : 1
      if (a.disk === undefined || b.disk === undefined) {
        if (a.disk !== undefined) return -1
        if (b.disk !== undefined) return 1
        return a.index - b.index
      }

      const aSystemDisk = rootDisk !== undefined && a.disk === rootDisk
      const bSystemDisk = rootDisk !== undefined && b.disk === rootDisk
      if (aSystemDisk !== bSystemDisk) return aSystemDisk ? -1 : 1
      if (a.disk !== b.disk) return DISK_NAME_COLLATOR.compare(a.disk, b.disk)
      return a.index - b.index
    })
    .map((entry) => entry.storage)
}

function parseStorages(
  dfLines: string[] | undefined,
  mountInfoLines: string[] | undefined,
  diskLines: string[] | undefined,
  zpoolLines: string[] | undefined,
): DiskStorage[] | undefined {
  const rows = parseDf(dfLines)
  if (rows.length === 0) return undefined

  const metaByMount = parseMountInfo(mountInfoLines)
  const disks = parseDisks(diskLines)
  const zpoolDevices = parseZpoolDevices(zpoolLines)
  const mounts: ParsedMount[] = []

  for (const row of rows) {
    const meta = metaByMount.get(row.mountPoint)
    if (meta !== undefined) {
      if (PSEUDO_FILESYSTEMS.has(meta.fsType) || meta.fsType.startsWith('cgroup')) continue
    } else if (isPseudoDevice(row.device)) {
      continue
    }
    if (row.totalBytes <= 0) continue

    const base = baseDiskName(row.device)
    const hardware = base !== undefined ? disks.get(base) : undefined

    mounts.push({
      mountPoint: row.mountPoint,
      device: row.device,
      totalBytes: row.totalBytes,
      usedBytes: Math.min(row.usedBytes, row.totalBytes),
      freeBytes: row.freeBytes,
      ...(meta !== undefined ? { fsType: meta.fsType } : {}),
      ...(meta?.readOnly === true ? { readOnly: true } : {}),
      hardware: hardware ?? {},
    })
  }

  if (mounts.length === 0) return undefined
  // `/` 永远是系统盘，固定排第一；其余按容量降序，避免每次打开顺序随机。
  mounts.sort((a, b) => {
    if (a.mountPoint === '/' || b.mountPoint === '/') {
      return a.mountPoint === '/' ? -1 : 1
    }
    return b.totalBytes - a.totalBytes
  })

  const order: StorageGroupKey[] = []
  const mountsByGroup = new Map<string, ParsedMount[]>()
  for (const mount of mounts) {
    const group = storageGroupOf(mount) ?? {
      id: `mount:${mount.mountPoint}`,
      name: mount.mountPoint,
      sharedPool: false,
    }
    const existing = mountsByGroup.get(group.id)
    if (existing !== undefined) {
      existing.push(mount)
    } else {
      mountsByGroup.set(group.id, [mount])
      order.push(group)
    }
  }

  const storages = order.map((group) =>
    toDiskStorage(group, mountsByGroup.get(group.id) ?? [], disks, zpoolDevices),
  )
  return sortStorages(storages).slice(0, MAX_DISK_STORAGES)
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
  const storages = parseStorages(
    sections.get('mounts'),
    sections.get('mountinfo'),
    sections.get('disks'),
    sections.get('zpools'),
  )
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
  if (storages !== undefined) details.storages = storages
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
