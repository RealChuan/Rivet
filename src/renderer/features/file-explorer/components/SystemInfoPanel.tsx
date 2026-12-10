import { RefreshCw, Server } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { SystemInfo } from '@shared/types/index.js'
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

interface MeterProps {
  label: string
  usedBytes: number
  freeBytes: number
  usedText: string
  totalText: string
}

/** 单条容量条：左侧标签、右侧已用/总量，条上标出 90% 阈值。 */
const Meter = ({ label, usedBytes, freeBytes, usedText, totalText }: MeterProps) => {
  const ratio = usageRatio(usedBytes, freeBytes)
  const fill = usageColor(ratio)
  const percent = Math.round(ratio * 100)

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-text-muted">{label}</span>
        <span className="tabular-nums text-text">
          {usedText} <span className="text-text-muted">/ {totalText}</span>
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <span
          className="relative h-1 flex-1 overflow-hidden rounded-full bg-border"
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
          className="w-8 shrink-0 text-right text-2xs tabular-nums"
          style={ratio >= 0.9 ? { color: fill } : undefined}
        >
          {percent}%
        </span>
      </div>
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

const SystemInfoBody = ({ sessionId }: { sessionId: string }) => {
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

        {diskMeter(info)}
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
}

/** SFTP 状态栏入口：打开后才执行一次系统信息探测，关闭即卸载。 */
export const SystemInfoPanel = ({ sessionId }: SystemInfoPanelProps) => {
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
          className="z-50 w-84 rounded-md border border-glass-border bg-glass-bg p-3 text-xs shadow-dropdown animate-menu-in outline-none"
        >
          <SystemInfoBody sessionId={sessionId} />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
