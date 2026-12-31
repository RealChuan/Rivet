import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ConnectionConfig } from '@shared/types/index.js'
import { SidebarRail } from './SidebarRail.js'

const connection: ConnectionConfig = {
  id: 'conn-1',
  name: 'Build Server',
  protocol: 'sftp',
  host: '10.0.0.8',
  port: 2222,
  username: 'deploy',
}

const renderRail = (connections: readonly ConnectionConfig[] = []) =>
  render(
    <SidebarRail
      connections={connections}
      activeSessionId={undefined}
      getSessionByConnectionId={() => undefined}
      onSelectSession={vi.fn()}
      onNewConnection={vi.fn()}
      onExpand={vi.fn()}
    />,
  )

describe('SidebarRail', () => {
  it('展开按钮悬浮时显示文字提示', async () => {
    renderRail()
    const button = screen.getByRole('button', { name: 'connection.expandSidebar' })

    await userEvent.hover(button)

    const tooltip = await screen.findByRole('tooltip', {}, { timeout: 2000 })
    expect(tooltip.textContent).toContain('connection.expandSidebar')
  })

  it('连接项悬浮时显示名称、协议与地址', async () => {
    renderRail([connection])
    const button = screen.getByTestId('connection-rail-item')

    await userEvent.hover(button)

    const tooltip = await screen.findByRole('tooltip', {}, { timeout: 2000 })
    expect(tooltip.textContent).toContain('Build Server')
    expect(tooltip.textContent).toContain('SFTP · deploy@10.0.0.8:2222')
  })
})
