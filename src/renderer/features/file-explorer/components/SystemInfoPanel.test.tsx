import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../../i18n/config.js'
import { SystemInfoPanel } from './SystemInfoPanel.js'

vi.unmock('i18next')
vi.unmock('react-i18next')

const mockSystemInfo = vi.fn()

vi.mock('../../../api/protocol.js', () => ({
  protocolApi: {
    systemInfo: (...args: unknown[]): unknown => mockSystemInfo(...args),
  },
}))

beforeAll(async () => {
  if (i18n.isInitialized) return
  await new Promise<void>((resolve) => {
    i18n.on('initialized', () => resolve())
  })
})

beforeEach(() => {
  mockSystemInfo.mockReset()
})

const renderPanel = (currentPath = '/') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <SystemInfoPanel sessionId="sess-1" currentPath={currentPath} />
      </I18nextProvider>
    </QueryClientProvider>,
  )
}

describe('SystemInfoPanel', () => {
  it('打开后展示系统与资源信息', async () => {
    mockSystemInfo.mockResolvedValue({
      commandAccess: true,
      os: 'Ubuntu 24.04.1 LTS',
      hostname: 'web-01',
      kernel: '6.8.0-45-generic',
      arch: 'x86_64',
      sshVersion: 'OpenSSH_8.4p1',
      virtualization: 'VMware',
      ips: ['10.1.1.127', '172.17.0.1'],
      cpuModel: 'Intel(R) Xeon(R) CPU E5-2680 v3 @ 2.50GHz',
      cpuUsagePercent: 1,
      uptimeSeconds: 372300,
      cpuCount: 8,
      load: { one: 0.42, five: 0.38, fifteen: 0.31 },
      memory: { totalBytes: 8192000 * 1024, availableBytes: 4096000 * 1024 },
      swap: { totalBytes: 1024 * 1024, freeBytes: 512 * 1024 },
      disk: { usedBytes: 1024 * 300, freeBytes: 1024 * 700 },
    })
    renderPanel()

    await userEvent.click(screen.getByRole('button', { name: 'System info' }))

    expect(await screen.findByText('Ubuntu 24.04.1 LTS')).toBeTruthy()
    expect(screen.getByText('web-01')).toBeTruthy()
    expect(screen.getByText('6.8.0-45-generic · x86_64')).toBeTruthy()
    expect(screen.getByText('OpenSSH_8.4p1 · VMware')).toBeTruthy()
    expect(screen.getByText('IP addresses')).toBeTruthy()
    expect(screen.getByText('10.1.1.127')).toBeTruthy()
    expect(screen.getByText('172.17.0.1')).toBeTruthy()
    expect(screen.getByText('4d 7h')).toBeTruthy()
    expect(screen.getByText('0.42 / 0.38 / 0.31')).toBeTruthy()
    expect(screen.getByText('CPU usage')).toBeTruthy()
    expect(screen.getByText('1%')).toBeTruthy()
    expect(screen.getByText('8 cores')).toBeTruthy()
    expect(screen.getByText('Intel(R) Xeon(R) CPU E5-2680 v3 @ 2.50GHz')).toBeTruthy()
    expect(screen.getByText('Memory')).toBeTruthy()
    expect(screen.getByText('Swap')).toBeTruthy()
    expect(screen.getByText('Disk')).toBeTruthy()
    expect(screen.getAllByText('System info')).toHaveLength(1)
    expect(mockSystemInfo).toHaveBeenCalledWith('sess-1')
  })

  it('展示挂载点列表，标记当前目录所在磁盘并显示能拿到的硬件信息', async () => {
    mockSystemInfo.mockResolvedValue({
      commandAccess: true,
      os: 'Debian 12',
      storages: [
        {
          id: 'dev:/dev/nvme0n1p2',
          name: '/dev/nvme0n1p2',
          fsType: 'ext4',
          totalBytes: 100 * 1024 ** 3,
          usedBytes: 40 * 1024 ** 3,
          freeBytes: 60 * 1024 ** 3,
          kind: 'ssd',
          interface: 'nvme',
          model: 'Samsung SSD 990 PRO 2TB',
          serial: 'S6Z1NJ0T123456',
          physicalDisks: ['nvme0n1'],
          mounts: [
            {
              mountPoint: '/',
              device: '/dev/nvme0n1p2',
              usedBytes: 40 * 1024 ** 3,
            },
          ],
        },
        {
          id: 'dev:/dev/sdb1',
          name: '/dev/sdb1',
          fsType: 'xfs',
          totalBytes: 2000 * 1024 ** 3,
          usedBytes: 1900 * 1024 ** 3,
          freeBytes: 100 * 1024 ** 3,
          kind: 'hdd',
          interface: 'sata',
          physicalDisks: ['sdb'],
          mounts: [
            {
              mountPoint: '/data',
              device: '/dev/sdb1',
              usedBytes: 1900 * 1024 ** 3,
              readOnly: true,
            },
          ],
        },
      ],
    })
    renderPanel('/data/projects')

    await userEvent.click(screen.getByRole('button', { name: 'System info' }))

    expect(await screen.findByText('Storage and mounts')).toBeTruthy()
    expect(screen.getByText('/data')).toBeTruthy()
    expect(screen.getByText('/dev/nvme0n1p2')).toBeTruthy()
    expect(screen.getByText('ext4')).toBeTruthy()
    expect(screen.getByText('SSD')).toBeTruthy()
    expect(screen.getByText('NVMe')).toBeTruthy()
    expect(screen.getByText('Samsung SSD 990 PRO 2TB')).toBeTruthy()
    expect(screen.getByText('Serial S6Z1NJ0T123456')).toBeTruthy()
    expect(screen.getByText('Physical disk nvme0n1')).toBeTruthy()
    expect(screen.getByText('Physical disk sdb')).toBeTruthy()
    expect(screen.getByText('Read-only')).toBeTruthy()
    expect(screen.getByText('Current folder')).toBeTruthy()
    expect(screen.queryByText('Disk')).toBeNull()
  })

  it('同一 ZFS 池的多个数据集合并为一项，容量不重复计算', async () => {
    const gib = 1024 ** 3
    const poolFree = 57.05 * gib
    const rootUsed = 3.71 * gib
    const homeUsed = 256 * 1024
    mockSystemInfo.mockResolvedValue({
      commandAccess: true,
      os: 'Debian 12',
      storages: [
        {
          id: 'zfs:zroot720c8',
          name: 'zroot720c8',
          fsType: 'zfs',
          totalBytes: rootUsed + homeUsed + poolFree,
          usedBytes: rootUsed + homeUsed,
          freeBytes: poolFree,
          physicalDisks: ['sda'],
          mounts: [
            {
              mountPoint: '/',
              device: 'zroot720c8/ROOT/oss',
              usedBytes: rootUsed,
            },
            {
              mountPoint: '/home',
              device: 'zroot720c8/home',
              usedBytes: homeUsed,
            },
          ],
        },
        {
          id: 'dev:/dev/sda2',
          name: '/dev/sda2',
          fsType: 'vfat',
          totalBytes: 510.98 * 1024 ** 2,
          usedBytes: 133.53 * 1024 ** 2,
          freeBytes: 377.45 * 1024 ** 2,
          kind: 'ssd',
          model: 'Virtual disk',
          physicalDisks: ['sda'],
          mounts: [
            {
              mountPoint: '/boot/efi',
              device: '/dev/sda2',
              usedBytes: 133.53 * 1024 ** 2,
            },
          ],
        },
      ],
    })
    renderPanel('/home/alice')

    await userEvent.click(screen.getByRole('button', { name: 'System info' }))

    expect(await screen.findByText('Storage and mounts')).toBeTruthy()
    expect(screen.getByText('2 storage units · 3 mounts')).toBeTruthy()
    expect(screen.getAllByText('Physical disk sda')).toHaveLength(2)
    expect(screen.getAllByTestId('disk-mount')).toHaveLength(2)
    expect(screen.getAllByTestId('disk-mount-point')).toHaveLength(2)
    expect(screen.getByText('zroot720c8')).toBeTruthy()
    expect(screen.getByText('zfs')).toBeTruthy()
    expect(screen.getByText('ROOT/oss')).toBeTruthy()
    expect(screen.getByText('home')).toBeTruthy()
    expect(screen.getByTitle('zroot720c8/ROOT/oss')).toBeTruthy()
    expect(screen.getByTitle('zroot720c8/home')).toBeTruthy()
    expect(screen.getByText('/ 60.76 GB')).toBeTruthy()
    expect(screen.queryByText('/ 57.05 GB')).toBeNull()
    expect(screen.getByText('Used 3.71 GB')).toBeTruthy()
    expect(screen.getByText('Used 256 KB')).toBeTruthy()
    expect(screen.getByText('/boot/efi')).toBeTruthy()

    const homeRow = screen.getByText('/home').closest('[data-testid="disk-mount-point"]')
    expect(homeRow?.textContent).toContain('Current folder')
    const rootRow = screen.getByText('/').closest('[data-testid="disk-mount-point"]')
    expect(rootRow?.textContent).not.toContain('Current folder')
  })

  it('挂载点过多时先折叠，可展开查看全部', async () => {
    mockSystemInfo.mockResolvedValue({
      commandAccess: true,
      os: 'Debian 12',
      storages: Array.from({ length: 7 }, (_value, index) => {
        const device = `/dev/sd${String.fromCharCode(98 + index)}1`
        return {
          id: `dev:${device}`,
          name: device,
          totalBytes: (index + 1) * 1024 ** 3,
          usedBytes: 0,
          freeBytes: (index + 1) * 1024 ** 3,
          mounts: [{ mountPoint: `/vol${index}`, device, usedBytes: 0 }],
        }
      }),
    })
    renderPanel()

    await userEvent.click(screen.getByRole('button', { name: 'System info' }))

    expect(await screen.findByText('1 more mount')).toBeTruthy()
    expect(screen.queryByText('/vol6')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: '1 more mount' }))

    expect(screen.getByText('/vol6')).toBeTruthy()
    expect(screen.getByText('Collapse')).toBeTruthy()
  })

  it('命令被拒绝时展示说明与磁盘容量', async () => {
    mockSystemInfo.mockResolvedValue({
      commandAccess: false,
      sshVersion: 'OpenSSH_8.4p1',
      disk: { usedBytes: 1024 * 300, freeBytes: 1024 * 700 },
    })
    renderPanel()

    await userEvent.click(screen.getByRole('button', { name: 'System info' }))

    expect(await screen.findByText('OpenSSH_8.4p1')).toBeTruthy()
    expect(
      await screen.findByText('This server does not allow commands; only disk usage is available.'),
    ).toBeTruthy()
    expect(screen.getByText('Disk')).toBeTruthy()
    expect(screen.queryByText('Uptime')).toBeNull()
  })

  it('探测失败时显示重试，点击后重新请求', async () => {
    mockSystemInfo.mockRejectedValue(new Error('probe failed'))
    renderPanel()

    await userEvent.click(screen.getByRole('button', { name: 'System info' }))

    expect(await screen.findByText('Could not read system info')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(mockSystemInfo).toHaveBeenCalledTimes(2))
  })
})
