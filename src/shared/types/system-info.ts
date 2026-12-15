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

/** 介质类型：SSD 来自 rotational=0；HDD 只在 SATA/SAS/USB 等物理总线上才认。 */
export type DiskKind = 'ssd' | 'hdd'

/** 总线类型，来自 `lsblk` 的 TRAN 列；无法识别时归到 other。 */
export type DiskInterface = 'nvme' | 'sata' | 'sas' | 'usb' | 'virtio' | 'mmc' | 'other'

/**
 * 一个存储单元下的挂载点。多个挂载点可以共享同一个存储单元
 * （例如 ZFS 池里的多个数据集，或同一块设备的多个挂载路径）。
 */
export interface DiskMount {
  readonly mountPoint: string
  readonly device: string
  /** 该挂载点自身的已用量；共享池里是数据集自己的用量，整块存储的总量在父级。 */
  readonly usedBytes: number
  /** 以只读方式挂载，写入会失败。 */
  readonly readOnly?: boolean
}

/**
 * 共享同一块底层存储的挂载点集合。
 * 容量来自 `df` 并按文件系统类型归并；硬件字段来自 `lsblk`/sysfs，按块设备名关联，读不到就缺失。
 */
export interface DiskStorage {
  /** 稳定标识，例如 `zfs:zroot720c8`、`dev:/dev/sda2`、`mount:/boot`。 */
  readonly id: string
  /** 展示名：ZFS 为池名，设备挂载为设备路径，无法归并时为挂载点。 */
  readonly name: string
  /** 文件系统类型，例如 ext4 / xfs / btrfs / zfs / nfs / apfs。 */
  readonly fsType?: string
  readonly totalBytes: number
  readonly usedBytes: number
  readonly freeBytes: number
  /** 物理磁盘型号；LVM、网络盘与容器卷通常没有。 */
  readonly model?: string
  readonly kind?: DiskKind
  readonly interface?: DiskInterface
  /** 硬件序列号；需要 sysfs 可读，容器里经常拿不到。 */
  readonly serial?: string
  /** 所属物理磁盘名（例如 `sda`、`nvme0n1`）；ZFS 池可能跨多块盘，无法可靠关联时缺失。 */
  readonly physicalDisks?: readonly string[]
  readonly mounts: readonly DiskMount[]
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
  /** 根卷容量；命令被拒时仍由 statvfs 提供。 */
  readonly disk?: DiskUsage
  /**
   * 已挂载存储：按底层存储/池归并，排序以物理盘为第一原则：
   * 含 `/` 的存储单元固定在前，同一物理盘的分区相邻；其余物理盘按盘名排序，
   * 无法可靠关联物理盘的存储单元置后；命令不可用或无 `df` 时缺失。
   */
  readonly storages?: readonly DiskStorage[]
}
