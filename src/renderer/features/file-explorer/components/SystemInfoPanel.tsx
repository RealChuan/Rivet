import { RefreshCw, Server } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DiskInterface, DiskStorage, SystemInfo } from '@shared/types/index.js'
import { formatFileSize } from '@shared/utils/index.js'
import { cn } from '../../../utils/index.js'
import { useSystemInfo } from '../hooks/use-system-info.js'

function usageRatio(usedBytes: number, freeBytes: number): number {
  const total = usedBytes + freeBytes
  if (!(total > 0)) return 0
  return Math.min(1, Math.max(0, usedBytes / total))
}

function usageColor(ratio: number): string {
  if (ratio >= 0.97) return 'var(--color-danger)'
  if (ratio >= 0.9) return 'var(--color-warning)'
  return 'var(--color-accent)'
}

const InfoRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="shrink-0 text-text-muted">{label}</dt>
    <dd className="min-w-0 truncate text-right tabular-nums text-text">{value}</dd>
  </div>
)

interface UsageBarProps {
  usedBytes: number
  freeBytes: number
}

/**
 * 容量条 + 固定宽度的百分比列。内存与各挂载点共用这一份几何，
 * 保证不同行之间条的起止位置完全对齐。
 */
const UsageBar = ({ usedBytes, freeBytes }: UsageBarProps) => {
  const ratio = usageRatio(usedBytes, freeBytes)
  const fill = usageColor(ratio)

  return (
    <div className="mt-1.5 flex items-center gap-2">
      <span
        className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-border"
        aria-hidden="true"
      >
        <span
          className="block h-full rounded-full"
          style={{ width: `${ratio * 100}%`, backgroundColor: fill }}
        />
        <span
          className="absolute inset-y-0 left-[90%] w-px"
          style={{ backgroundColor: 'var(--color-titlebar)' }}
        />
      </span>
      <span
        className="w-9 shrink-0 text-right text-2xs tabular-nums"
        style={ratio >= 0.9 ? { color: fill } : undefined}
      >
        {Math.round(ratio * 100)}%
      </span>
    </div>
  )
}

interface MeterProps {
  label: string
  usedBytes: number
  freeBytes: number
  usedText: string
  totalText: string
}

/** 单条容量条：左侧标签、右侧已用/总量，条上标出 90% 阈值。 */
const Meter = ({ label, usedBytes, freeBytes, usedText, totalText }: MeterProps) => {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-text-muted">{label}</span>
        <span className="tabular-nums text-text">
          {usedText} <span className="text-text-muted">/ {totalText}</span>
        </span>
      </div>
      <UsageBar usedBytes={usedBytes} freeBytes={freeBytes} />
    </div>
  )
}

const MOUNT_PREVIEW_LIMIT = 6

const INTERFACE_LABELS: Record<DiskInterface, string> = {
  nvme: 'NVMe',
  sata: 'SATA',
  sas: 'SAS',
  usb: 'USB',
  virtio: 'virtio',
  mmc: 'MMC',
  other: '',
}

/** 当前目录所在挂载点：取最长前缀匹配，避免 `/` 把所有路径都算作命中。 */
function findCurrentMount(
  storages: readonly DiskStorage[],
  currentPath: string,
): string | undefined {
  let match: string | undefined
  for (const storage of storages) {
    for (const mount of storage.mounts) {
      const prefix = mount.mountPoint.endsWith('/') ? mount.mountPoint : `${mount.mountPoint}/`
      if (currentPath !== mount.mountPoint && !currentPath.startsWith(prefix)) continue
      if (match === undefined || mount.mountPoint.length > match.length) match = mount.mountPoint
    }
  }
  return match
}

const CurrentMountBadge = () => {
  const { t } = useTranslation()
  return (
    <span className="shrink-0 rounded bg-accent-light px-1 py-0.5 text-2xs leading-none text-accent">
      {t(($) => $.systemInfo.currentMount)}
    </span>
  )
}

const ReadOnlyBadge = () => {
  const { t } = useTranslation()
  return (
    <span className="shrink-0 rounded bg-warning-light px-1 py-0.5 text-2xs leading-none text-warning">
      {t(($) => $.systemInfo.readOnly)}
    </span>
  )
}

interface StorageRowProps {
  storage: DiskStorage
  currentMount: string | undefined
}

/** 一个存储单元：容量、文件系统与硬件信息；多个挂载点时用缩进树形逐项列出。 */
const StorageRow = ({ storage, currentMount }: StorageRowProps) => {
  const { t, i18n } = useTranslation()
  const onlyMount = storage.mounts.length === 1 ? storage.mounts[0] : undefined
  const title = onlyMount?.mountPoint ?? storage.name
  const interfaceLabel = storage.interface === undefined ? '' : INTERFACE_LABELS[storage.interface]
  const physicalDiskLabel =
    storage.physicalDisks === undefined
      ? undefined
      : t(($) => $.systemInfo.physicalDisk, { disks: storage.physicalDisks.join(', ') })
  const hasHardwareLine =
    onlyMount !== undefined ||
    storage.kind !== undefined ||
    storage.interface !== undefined ||
    storage.model !== undefined
  const poolPrefix = `${storage.name}/`

  return (
    <div data-testid="disk-mount">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 shrink truncate text-sm font-medium text-text" title={title}>
          {title}
        </span>
        {storage.fsType !== undefined && (
          <span className="shrink-0 rounded bg-subtle-hover px-1.5 py-0.5 text-2xs leading-none text-text-muted">
            {storage.fsType}
          </span>
        )}
        {physicalDiskLabel !== undefined && (
          <span className="min-w-0 truncate text-2xs text-text-muted" title={physicalDiskLabel}>
            {physicalDiskLabel}
          </span>
        )}
        {onlyMount !== undefined && onlyMount.mountPoint === currentMount && <CurrentMountBadge />}
        {onlyMount?.readOnly === true && <ReadOnlyBadge />}
        <span className="ml-auto shrink-0 whitespace-nowrap text-xs tabular-nums text-text">
          {formatFileSize(storage.usedBytes, i18n.language)}{' '}
          <span className="text-text-muted">
            / {formatFileSize(storage.totalBytes, i18n.language)}
          </span>
        </span>
      </div>

      <UsageBar usedBytes={storage.usedBytes} freeBytes={storage.freeBytes} />

      {hasHardwareLine && (
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-2xs leading-4 text-text-muted">
          {onlyMount !== undefined && (
            <span className="max-w-full truncate font-mono" title={onlyMount.device}>
              {onlyMount.device}
            </span>
          )}
          {storage.kind !== undefined && <span>{storage.kind.toUpperCase()}</span>}
          {interfaceLabel.length > 0 && <span>{interfaceLabel}</span>}
          {storage.model !== undefined && (
            <span className="max-w-full truncate" title={storage.model}>
              {storage.model}
            </span>
          )}
        </div>
      )}

      {onlyMount === undefined && (
        <div className="mt-2">
          {storage.mounts.map((mount, index) => {
            const deviceLabel =
              mount.device === storage.name
                ? undefined
                : storage.id.startsWith('zfs:') && mount.device.startsWith(poolPrefix)
                  ? mount.device.slice(poolPrefix.length)
                  : mount.device
            const isLast = index === storage.mounts.length - 1

            return (
              <div
                key={mount.mountPoint}
                className="relative py-1.5 pl-5"
                data-testid="disk-mount-point"
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-0 w-px bg-border ${isLast ? 'h-[15px]' : 'bottom-0'}`}
                />
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-[15px] h-px w-3 bg-border"
                />
                <div className="flex items-baseline gap-2">
                  <span
                    className="min-w-0 shrink truncate text-xs text-text"
                    title={mount.mountPoint}
                  >
                    {mount.mountPoint}
                  </span>
                  {mount.mountPoint === currentMount && <CurrentMountBadge />}
                  {mount.readOnly && <ReadOnlyBadge />}
                  <span className="ml-auto shrink-0 whitespace-nowrap text-2xs tabular-nums text-text-muted">
                    {t(($) => $.systemInfo.mountUsed)}{' '}
                    {formatFileSize(mount.usedBytes, i18n.language)}
                  </span>
                </div>
                {deviceLabel !== undefined && (
                  <div
                    className="mt-0.5 truncate font-mono text-2xs leading-4 text-text-muted"
                    title={mount.device}
                  >
                    {deviceLabel}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {storage.serial !== undefined && (
        <div
          className="mt-0.5 truncate font-mono text-2xs leading-4 text-text-muted"
          title={storage.serial}
        >
          {t(($) => $.systemInfo.diskSerial)} {storage.serial}
        </div>
      )}
    </div>
  )
}

interface StorageListProps {
  storages: readonly DiskStorage[]
  currentPath: string
}

const StorageList = ({ storages, currentPath }: StorageListProps) => {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const currentMount = findCurrentMount(storages, currentPath)
  const totalMounts = storages.reduce((sum, storage) => sum + storage.mounts.length, 0)
  const hiddenCount = storages.length - MOUNT_PREVIEW_LIMIT

  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-semibold text-text">{t(($) => $.systemInfo.mounts)}</span>
        <span className="text-2xs tabular-nums text-text-muted">
          {t(($) => $.systemInfo.storageCount, { count: storages.length })}
          {' · '}
          {t(($) => $.systemInfo.mountCount, { count: totalMounts })}
        </span>
      </div>

      <div className="mt-3 space-y-3.5">
        {(expanded ? storages : storages.slice(0, MOUNT_PREVIEW_LIMIT)).map((storage) => (
          <StorageRow key={storage.id} storage={storage} currentMount={currentMount} />
        ))}
      </div>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-2.5 text-2xs text-accent hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
        >
          {expanded
            ? t(($) => $.systemInfo.collapseMounts)
            : t(($) => $.systemInfo.moreMounts, { count: hiddenCount })}
        </button>
      )}
    </div>
  )
}

const PanelSkeleton = () => (
  <div className="mt-3 space-y-2" aria-hidden="true">
    {[74, 52, 88, 64].map((width) => (
      <div
        key={width}
        className="h-3 rounded animate-skeleton-shimmer"
        style={{
          width: `${width}%`,
          background:
            'linear-gradient(90deg, var(--color-hover) 25%, var(--color-subtle-hover) 37%, var(--color-hover) 63%)',
          backgroundSize: '200% 100%',
        }}
      />
    ))}
  </div>
)

const SystemInfoBody = ({ sessionId, currentPath }: { sessionId: string; currentPath: string }) => {
  const { t, i18n } = useTranslation()
  const { info, isRefreshing, failed, refresh } = useSystemInfo(sessionId)

  const refreshButton = (
    <button
      type="button"
      onClick={refresh}
      disabled={isRefreshing}
      aria-label={t(($) => $.systemInfo.refresh)}
      title={t(($) => $.systemInfo.refresh)}
      className="rounded p-1 text-text-muted transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2 disabled:text-disabled"
    >
      <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
    </button>
  )

  const errorLine = (
    <div className="mt-3 flex items-center gap-2 text-2xs text-danger">
      <span>{t(($) => $.systemInfo.loadFailed)}</span>
      <button
        type="button"
        onClick={refresh}
        className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
      >
        {t(($) => $.systemInfo.retry)}
      </button>
    </div>
  )

  const diskMeter = (systemInfo: SystemInfo): ReactNode =>
    systemInfo.disk ? (
      <div className="mt-3">
        <Meter
          label={t(($) => $.systemInfo.disk)}
          usedBytes={systemInfo.disk.usedBytes}
          freeBytes={systemInfo.disk.freeBytes}
          usedText={formatFileSize(systemInfo.disk.usedBytes, i18n.language)}
          totalText={formatFileSize(
            systemInfo.disk.usedBytes + systemInfo.disk.freeBytes,
            i18n.language,
          )}
        />
      </div>
    ) : null

  /** 有存储列表时按存储单元展示；否则退回根卷容量条（只有 statvfs 可用的情况）。 */
  const diskSection = (systemInfo: SystemInfo): ReactNode =>
    systemInfo.storages !== undefined && systemInfo.storages.length > 0 ? (
      <StorageList storages={systemInfo.storages} currentPath={currentPath} />
    ) : (
      diskMeter(systemInfo)
    )

  const connectionMeta = (systemInfo: SystemInfo): string =>
    [systemInfo.sshVersion, systemInfo.virtualization]
      .filter((value): value is string => value !== undefined)
      .join(' · ')

  let header: ReactNode = null
  let body: ReactNode
  if (info === null) {
    body = failed ? errorLine : <PanelSkeleton />
  } else if (!info.commandAccess) {
    const meta = connectionMeta(info)
    if (meta.length > 0) {
      header = <div className="break-all font-mono text-2xs text-text-muted">{meta}</div>
    }
    body = (
      <>
        <div className="mt-3 border-t border-border pt-3 text-2xs text-text-muted">
          {info.disk
            ? t(($) => $.systemInfo.commandUnavailable)
            : t(($) => $.systemInfo.unavailable)}
        </div>
        {diskMeter(info)}
      </>
    )
  } else {
    const kernelLine = [info.kernel, info.arch]
      .filter((value): value is string => value !== undefined)
      .join(' · ')
    const connection = connectionMeta(info)
    const uptime =
      info.uptimeSeconds === undefined
        ? null
        : info.uptimeSeconds >= 86400
          ? t(($) => $.systemInfo.uptimeDaysHours, {
              days: Math.floor(info.uptimeSeconds / 86400),
              hours: Math.floor((info.uptimeSeconds % 86400) / 3600),
            })
          : info.uptimeSeconds >= 3600
            ? t(($) => $.systemInfo.uptimeHoursMinutes, {
                hours: Math.floor(info.uptimeSeconds / 3600),
                minutes: Math.floor((info.uptimeSeconds % 3600) / 60),
              })
            : t(($) => $.systemInfo.uptimeMinutes, {
                minutes: Math.max(1, Math.floor(info.uptimeSeconds / 60)),
              })
    const load = info.load
      ? [info.load.one, info.load.five, info.load.fifteen]
          .map((value) => value.toFixed(2))
          .join(' / ')
      : null
    const cpu =
      info.cpuCount === undefined ? null : t(($) => $.systemInfo.cpuCores, { count: info.cpuCount })
    const cpuUsage = info.cpuUsagePercent === undefined ? null : `${info.cpuUsagePercent}%`
    const swapUsed = info.swap ? Math.max(0, info.swap.totalBytes - info.swap.freeBytes) : 0
    const usedMemory = info.memory
      ? Math.max(0, info.memory.totalBytes - info.memory.availableBytes)
      : 0

    header = (
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-text" title={info.os}>
          {info.os ?? '—'}
        </div>
        <div className="mt-1 flex flex-col gap-1 font-mono text-2xs leading-4 text-text-muted">
          {info.hostname !== undefined && <span className="break-all">{info.hostname}</span>}
          {kernelLine.length > 0 && <span className="break-all">{kernelLine}</span>}
          {connection.length > 0 && <span className="break-all">{connection}</span>}
          {info.ips !== undefined && info.ips.length > 0 && (
            <div className="mt-0.5 flex gap-2">
              <span className="shrink-0 font-sans">{t(($) => $.systemInfo.ipAddresses)}</span>
              <div className="flex min-w-0 flex-col gap-0.5">
                {info.ips.map((ip) => (
                  <span key={ip} className="break-all">
                    {ip}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    )

    body = (
      <>
        {(uptime !== null || load !== null || cpuUsage !== null || cpu !== null) && (
          <dl className="mt-3 space-y-1.5 border-t border-border pt-3">
            {uptime !== null && <InfoRow label={t(($) => $.systemInfo.uptime)} value={uptime} />}
            {load !== null && <InfoRow label={t(($) => $.systemInfo.load)} value={load} />}
            {cpuUsage !== null && (
              <InfoRow label={t(($) => $.systemInfo.cpuUsage)} value={cpuUsage} />
            )}
            {cpu !== null && (
              <div>
                <InfoRow label={t(($) => $.systemInfo.cpu)} value={cpu} />
                {info.cpuModel !== undefined && (
                  <div className="mt-0.5 break-all font-mono text-2xs leading-4 text-text-muted">
                    {info.cpuModel}
                  </div>
                )}
              </div>
            )}
          </dl>
        )}

        {info.memory && (
          <div className="mt-3">
            <Meter
              label={t(($) => $.systemInfo.memory)}
              usedBytes={usedMemory}
              freeBytes={info.memory.availableBytes}
              usedText={formatFileSize(usedMemory, i18n.language)}
              totalText={formatFileSize(info.memory.totalBytes, i18n.language)}
            />
          </div>
        )}

        {info.swap && (
          <dl className="mt-2">
            <InfoRow
              label={t(($) => $.systemInfo.swap)}
              value={`${formatFileSize(swapUsed, i18n.language)} / ${formatFileSize(
                info.swap.totalBytes,
                i18n.language,
              )}`}
            />
          </dl>
        )}

        {diskSection(info)}
        {failed && errorLine}
      </>
    )
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">{header}</div>
        {refreshButton}
      </div>
      {body}
    </div>
  )
}

interface SystemInfoPanelProps {
  sessionId: string
  /** 当前浏览目录，用来标记它所在的挂载点。 */
  currentPath: string
}

/** SFTP 状态栏入口：打开后才执行一次系统信息探测，关闭即卸载。 */
export const SystemInfoPanel = ({ sessionId, currentPath }: SystemInfoPanelProps) => {
  const { t } = useTranslation()

  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={t(($) => $.systemInfo.title)}
          className="flex min-h-6 items-center gap-1.5 rounded px-1.5 text-xs text-text-muted transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
        >
          <Server className="h-3.5 w-3.5" />
          <span>{t(($) => $.systemInfo.title)}</span>
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          aria-label={t(($) => $.systemInfo.title)}
          className="z-50 w-[26rem] max-h-[min(32rem,calc(100vh-4rem))] overflow-y-auto overscroll-contain rounded-md border border-glass-border bg-glass-bg p-3.5 text-xs shadow-dropdown animate-menu-in outline-none"
        >
          <SystemInfoBody sessionId={sessionId} currentPath={currentPath} />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
