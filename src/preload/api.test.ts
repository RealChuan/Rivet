/* eslint-disable @typescript-eslint/unbound-method -- vitest mock 需要直接引用方法 */
import { ipcRenderer, webUtils } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { electronAPI } from './api.js'

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.resetModules()
})

describe('preload electronAPI', () => {
  it('请求类方法通过 invoke 透传契约通道与参数', async () => {
    await electronAPI.protocol.list('s1', '/dir', 'req-1', 200)
    await electronAPI.config.set('uiSettings', { theme: 'dark' })
    await electronAPI.window.getState()

    expect(vi.mocked(ipcRenderer.invoke).mock.calls).toEqual([
      ['protocol.list', 's1', '/dir', 'req-1', 200],
      ['config.set', 'uiSettings', { theme: 'dark' }],
      ['window.getState'],
    ])
  })

  it('单向方法走 send，事件订阅注册 ipcRenderer listener', () => {
    electronAPI.app.setTheme('dark')
    electronAPI.terminal.write('t1', new Uint8Array([1]))
    const off = electronAPI.protocol.onSessionDisconnected(vi.fn())

    expect(vi.mocked(ipcRenderer.send).mock.calls).toEqual([
      ['app.setTheme', 'dark'],
      ['terminal.write', 't1', new Uint8Array([1])],
    ])
    expect(vi.mocked(ipcRenderer.on).mock.calls[0]?.[0]).toBe('protocol.sessionDisconnected')
    expect(typeof off).toBe('function')
  })

  it('transfer.cancelAll 透传会话与方向', async () => {
    await electronAPI.transfer.cancelAll('s1', 'upload')

    expect(vi.mocked(ipcRenderer.invoke)).toHaveBeenCalledWith('transfer.cancelAll', 's1', 'upload')
  })

  it('transfer.tasksRemoved 事件订阅注册 listener', () => {
    const off = electronAPI.transfer.onTasksRemoved(vi.fn())

    expect(vi.mocked(ipcRenderer.on).mock.calls.at(-1)?.[0]).toBe('transfer.tasksRemoved')
    expect(typeof off).toBe('function')
  })

  it('getPathForFile 直接调用 webUtils，不经过 IPC', () => {
    const file = new File(['x'], 'a.txt')

    electronAPI.dialog.getPathForFile(file)

    expect(webUtils.getPathForFile).toHaveBeenCalledWith(file)
    expect(vi.mocked(ipcRenderer.invoke)).not.toHaveBeenCalled()
  })

  it('windowChrome 从启动参数解析，缺省为 custom', async () => {
    expect(electronAPI.env.windowChrome).toBe('custom')

    const originalArgv = process.argv
    process.argv = [...originalArgv, '--rivet-window-chrome=wco']
    try {
      vi.resetModules()
      const { electronAPI: reloaded } = await import('./api.js')
      expect(reloaded.env.windowChrome).toBe('wco')
    } finally {
      process.argv = originalArgv
    }
  })
})
