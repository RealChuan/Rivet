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

const renderPanel = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <SystemInfoPanel sessionId="sess-1" />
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
