/** 系统负载，对应 1 / 5 / 15 分钟平均值。 */
export interface LoadAverage {
  readonly one: number
  readonly five: number
  readonly fifteen: number
}

/** 物理内存；`availableBytes` 是内核估算的可再用内存，不是 MemFree。 */
export interface MemoryUsage {
  readonly totalBytes: number
  readonly availableBytes: number
}

/** 交换分区；总容量为 0 时不会返回。 */
export interface SwapUsage {
  readonly totalBytes: number
  readonly freeBytes: number
}

/** 根卷容量，单位字节。 */
export interface DiskUsage {
  readonly usedBytes: number
  readonly freeBytes: number
}

/**
 * SFTP 会话的系统信息。字段都来自一次只读命令探测；
 * `commandAccess` 为 false 表示服务端拒绝命令执行，其余字段缺失。
 */
export interface SystemInfo {
  readonly commandAccess: boolean
  readonly os?: string
  readonly hostname?: string
  readonly kernel?: string
  readonly arch?: string
  /** 握手阶段的 SSH 服务端标识，例如 OpenSSH_8.4p1。 */
  readonly sshVersion?: string
  /** systemd-detect-virt 的结果；物理机与未检测到时缺失。 */
  readonly virtualization?: string
  /** 非回环的全局地址，按系统返回顺序。 */
  readonly ips?: readonly string[]
  readonly cpuModel?: string
  readonly cpuUsagePercent?: number
  readonly uptimeSeconds?: number
  readonly cpuCount?: number
  readonly load?: LoadAverage
  readonly memory?: MemoryUsage
  readonly swap?: SwapUsage
  readonly disk?: DiskUsage
}
