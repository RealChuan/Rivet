import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConnectionConfig, ConnectRequest, FileInfo } from '@shared/types/index.js'
import { TRANSFER_DIRECTION } from '@shared/constants/index.js'
import { appApi } from './app.js'
import { clipboardApi } from './clipboard.js'
import { configApi } from './config.js'
import { dialogApi } from './dialog.js'
import { hostKeyApi } from './hostKey.js'
import { playerApi } from './player.js'
import { protocolApi } from './protocol.js'
import { ApiError } from './result.js'
import { systemApi } from './system.js'
import { terminalApi } from './terminal.js'
import { transferApi } from './transfer.js'
import { windowApi } from './window.js'

const CONNECTION: ConnectionConfig = {
  id: 'conn-1',
  name: 'Example',
  protocol: 'sftp',
  host: 'example.com',
  port: 22,
  username: 'user',
  authKind: 'password',
}

const FILE: FileInfo = {
  name: 'a.txt',
  type: 'file',
  size: 1,
  modifyTime: 0,
  absolutePath: '/a.txt',
  isHidden: false,
}

function createApiStub() {
  return {
    app: {
      confirmClose: vi.fn(),
      setTheme: vi.fn(),
      setLocale: vi.fn(),
      onCloseRequested: vi.fn(),
      onCleanupStarted: vi.fn(),
    },
    clipboard: { writeText: vi.fn(), readText: vi.fn() },
    protocol: {
      connect: vi.fn(),
      disconnect: vi.fn(),
      listBuckets: vi.fn(),
      list: vi.fn(),
      stat: vi.fn(),
      systemInfo: vi.fn(),
      mkdir: vi.fn(),
      rename: vi.fn(),
      chmod: vi.fn(),
      delete: vi.fn(),
      deleteFast: vi.fn(),
      shareLink: vi.fn(),
      copy: vi.fn(),
      copyFast: vi.fn(),
      move: vi.fn(),
      cancel: vi.fn().mockResolvedValue(undefined),
      calculateFolderStats: vi.fn(),
      cancelCalculateFolderStats: vi.fn().mockResolvedValue(undefined),
      onFolderStatsProgress: vi.fn(),
      onSessionDisconnected: vi.fn(),
    },
    config: { get: vi.fn(), set: vi.fn() },
    transfer: {
      add: vi.fn(),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
      retry: vi.fn(),
      retryAll: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      getTasks: vi.fn(),
      getConcurrency: vi.fn(),
      setConcurrency: vi.fn(),
      getFolderConcurrency: vi.fn(),
      setFolderConcurrency: vi.fn(),
      getSpeedLimit: vi.fn(),
      setSpeedLimit: vi.fn(),
      checkLocalFiles: vi.fn(),
      getLastDir: vi.fn(),
      setLastDir: vi.fn(),
      onTasksEnqueued: vi.fn(),
      onProgress: vi.fn(),
      onTasksCompleted: vi.fn(),
      onTasksFailed: vi.fn(),
      onTasksStatusChanged: vi.fn(),
      onTasksRemoved: vi.fn(),
    },
    dialog: { getPathForFile: vi.fn(), showOpenDialog: vi.fn(), showSaveDialog: vi.fn() },
    hostKey: { trust: vi.fn() },
    player: { play: vi.fn(), getPlayAddress: vi.fn(), onOutput: vi.fn() },
    image: {
      getThumbnail: vi.fn(),
      putThumbnail: vi.fn(),
      setActive: vi.fn(),
      saveAs: vi.fn(),
    },
    system: {
      getTempDir: vi.fn(),
      getDownloadDir: vi.fn(),
      supportsGlass: vi.fn(),
      generateUuid: vi.fn(),
      getLogDir: vi.fn(),
      getCacheSize: vi.fn(),
      clearCache: vi.fn(),
      openLogDir: vi.fn(),
    },
    terminal: {
      open: vi.fn(),
      close: vi.fn(),
      write: vi.fn(),
      resize: vi.fn(),
      onData: vi.fn(),
      onExit: vi.fn(),
    },
    window: {
      getState: vi.fn(),
      minimize: vi.fn(),
      toggleMaximize: vi.fn(),
      close: vi.fn(),
      onStateChanged: vi.fn(),
    },
    env: { windowChrome: 'wco', platform: 'win32' },
  }
}

let api: ReturnType<typeof createApiStub>

beforeEach(() => {
  api = createApiStub()
  Object.defineProperty(window, 'electronAPI', { value: api, configurable: true })
})

describe('protocolApi', () => {
  it('list 成功时返回裸数组', async () => {
    api.protocol.list.mockResolvedValue({ success: true, value: [FILE], error: undefined })

    await expect(protocolApi.list('s1', '/')).resolves.toEqual([FILE])
  })

  it('list 失败时抛 ApiError', async () => {
    api.protocol.list.mockResolvedValue({
      success: false,
      value: undefined,
      error: { code: 'LIST_ERROR', message: 'boom' },
    })

    await expect(protocolApi.list('s1', '/')).rejects.toBeInstanceOf(ApiError)
  })

  it('list 收到 abort 时取消同一个 requestId', () => {
    api.protocol.list.mockReturnValue(new Promise(() => {}))
    const controller = new AbortController()

    void protocolApi.list('s1', '/', controller.signal)
    const [, , requestId] = api.protocol.list.mock.calls[0] as [string, string, string]
    controller.abort()

    expect(api.protocol.cancel).toHaveBeenCalledWith(requestId)
  })

  it('deleteFast 透传参数并解包', async () => {
    api.protocol.deleteFast.mockResolvedValue({
      success: true,
      value: undefined,
      error: undefined,
    })

    await protocolApi.deleteFast('s1', FILE)

    expect(api.protocol.deleteFast).toHaveBeenCalledWith('s1', FILE)
  })

  it('connect 带上 requestId 并在 abort 时取消它', () => {
    api.protocol.connect.mockReturnValue(new Promise(() => {}))
    const controller = new AbortController()

    void protocolApi.connect({ connection: CONNECTION }, controller.signal)
    const [, requestId] = api.protocol.connect.mock.calls[0] as [ConnectRequest, string]
    controller.abort()

    expect(requestId).toEqual(expect.any(String))
    expect(api.protocol.cancel).toHaveBeenCalledWith(requestId)
  })

  it('connect 对已取消的 signal 不发 IPC', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      protocolApi.connect({ connection: CONNECTION }, controller.signal),
    ).rejects.toThrow()
    expect(api.protocol.connect).not.toHaveBeenCalled()
  })
})

describe('configApi', () => {
  it('get 把 null 原样返回', async () => {
    api.config.get.mockResolvedValue({ success: true, value: null, error: null })

    await expect(configApi.get('uiSettings')).resolves.toBeNull()
  })

  it('get 失败时抛 ApiError', async () => {
    api.config.get.mockResolvedValue({
      success: false,
      value: null,
      error: { code: 'CONFIG_ERROR', message: 'x' },
    })

    await expect(configApi.get('uiSettings')).rejects.toMatchObject({ code: 'CONFIG_ERROR' })
  })
})

describe('transferApi', () => {
  it('getTasks 解包 value', async () => {
    api.transfer.getTasks.mockResolvedValue({ success: true, value: [], error: null })

    await expect(transferApi.getTasks()).resolves.toEqual([])
  })

  it('cancelAll 透传会话与方向并解包', async () => {
    api.transfer.cancelAll.mockResolvedValue({ success: true, value: undefined })

    await transferApi.cancelAll('s1', TRANSFER_DIRECTION.UPLOAD)

    expect(api.transfer.cancelAll).toHaveBeenCalledWith('s1', TRANSFER_DIRECTION.UPLOAD)
  })
})

describe('dialogApi', () => {
  it('getPathForFile 不经过 IPC', () => {
    api.dialog.getPathForFile.mockReturnValue('/tmp/a')

    expect(dialogApi.getPathForFile(new File([], 'a'))).toBe('/tmp/a')
  })

  it('showOpenDialog 失败时抛出 ApiError 并保留错误码', async () => {
    api.dialog.showOpenDialog.mockResolvedValue({
      success: false,
      error: { code: 'DIALOG_ERROR', message: 'denied' },
    })

    await expect(dialogApi.showOpenDialog({ properties: ['openFile'] })).rejects.toMatchObject({
      code: 'DIALOG_ERROR',
    })
  })
})

describe('其他命名空间的薄契约', () => {
  it('appApi 透传主题与区域设置，confirmClose 解包', async () => {
    api.app.confirmClose.mockResolvedValue({ success: true, value: null })
    api.app.onCloseRequested.mockReturnValue(() => undefined)

    await appApi.confirmClose()
    appApi.setTheme('dark')
    appApi.setLocale('zh-CN')

    expect(api.app.confirmClose).toHaveBeenCalledOnce()
    expect(api.app.setTheme).toHaveBeenCalledWith('dark')
    expect(api.app.setLocale).toHaveBeenCalledWith('zh-CN')
  })

  it('clipboardApi 读写文本并解包', async () => {
    api.clipboard.writeText.mockResolvedValue({ success: true, value: null })
    api.clipboard.readText.mockResolvedValue({ success: true, value: 'copied' })

    await clipboardApi.writeText('hello')

    await expect(clipboardApi.readText()).resolves.toBe('copied')
    expect(api.clipboard.writeText).toHaveBeenCalledWith('hello')
  })

  it('hostKeyApi 透传信任记录', async () => {
    api.hostKey.trust.mockResolvedValue({ success: true, value: null })
    const record = { host: 'example.com', port: 22, algorithm: 'ssh-ed25519', fingerprint: 'fp' }

    await hostKeyApi.trust(record)

    expect(api.hostKey.trust).toHaveBeenCalledWith(record)
  })

  it('systemApi 解包字符串与布尔值', async () => {
    api.system.getLogDir.mockResolvedValue({ success: true, value: '/logs' })
    api.system.supportsGlass.mockResolvedValue(true)

    await expect(systemApi.getLogDir()).resolves.toBe('/logs')
    await expect(systemApi.supportsGlass()).resolves.toBe(true)
  })

  it('terminalApi.open 解包 terminalId，write/resize 走单向调用', async () => {
    api.terminal.open.mockResolvedValue({ success: true, value: { terminalId: 't1' } })
    const request = { terminalId: 't1', sessionId: 's1', cols: 80, rows: 24, cwd: '/' }

    await expect(terminalApi.open(request)).resolves.toEqual({ terminalId: 't1' })
    terminalApi.write('t1', new Uint8Array([1, 2]))
    terminalApi.resize('t1', 80, 24)

    expect(api.terminal.open).toHaveBeenCalledWith(request)
    expect(api.terminal.write).toHaveBeenCalledWith('t1', new Uint8Array([1, 2]))
    expect(api.terminal.resize).toHaveBeenCalledWith('t1', 80, 24)
  })

  it('windowApi.getState 解包，单向窗口控制直接转发', async () => {
    api.window.getState.mockResolvedValue({ success: true, value: { isMaximized: true } })

    await expect(windowApi.getState()).resolves.toEqual({ isMaximized: true })
    windowApi.minimize()
    windowApi.toggleMaximize()
    windowApi.close()

    expect(api.window.minimize).toHaveBeenCalledOnce()
    expect(api.window.toggleMaximize).toHaveBeenCalledOnce()
    expect(api.window.close).toHaveBeenCalledOnce()
  })

  it('protocolApi chmod / shareLink / copyFast 解包与失败抛错', async () => {
    api.protocol.chmod.mockResolvedValue({ success: true, value: null })
    api.protocol.shareLink.mockResolvedValue({ success: true, value: 'https://signed' })
    api.protocol.copyFast.mockResolvedValue({
      success: false,
      error: { code: 'COPY_ERROR', message: 'failed' },
    })

    await protocolApi.chmod('s1', FILE, 0o755)
    await expect(protocolApi.shareLink('s1', FILE, 3600)).resolves.toBe('https://signed')
    await expect(
      protocolApi.copyFast('s1', [{ file: FILE, targetPath: '/dir/b' }]),
    ).rejects.toMatchObject({
      code: 'COPY_ERROR',
    })

    expect(api.protocol.chmod).toHaveBeenCalledWith('s1', FILE, 0o755)
    expect(api.protocol.shareLink).toHaveBeenCalledWith('s1', FILE, 3600)
  })

  it('protocolApi.delete 批量透传并返回逐项失败列表', async () => {
    const failures = [
      { path: FILE.absolutePath, error: { code: 'DELETE_ERROR', message: 'denied' } },
    ]
    api.protocol.delete.mockResolvedValue({ success: true, value: failures })

    await expect(protocolApi.delete('s1', [FILE])).resolves.toEqual(failures)
    expect(api.protocol.delete).toHaveBeenCalledWith('s1', [FILE])
  })
})

describe('playerApi', () => {
  it('play 成功时解包 void', async () => {
    api.player.play.mockResolvedValue({ success: true, value: undefined, error: null })

    await expect(playerApi.play('vlc', 's1', ['/a.mp4'], '/a.mp4')).resolves.toBeUndefined()
    expect(api.player.play).toHaveBeenCalledWith('vlc', 's1', ['/a.mp4'], '/a.mp4')
  })

  it('getPlayAddress 返回地址失败时抛 ApiError', async () => {
    api.player.getPlayAddress.mockResolvedValue({
      success: false,
      value: null,
      error: { code: 'INVALID_CONFIG', message: 'bad config' },
    })

    await expect(playerApi.getPlayAddress('s1', '/a.mp4')).rejects.toBeInstanceOf(ApiError)
  })

  it('onOutput 订阅播放器输出事件', () => {
    const unsubscribe = vi.fn()
    api.player.onOutput.mockReturnValue(unsubscribe)
    const callback = vi.fn()

    const result = playerApi.onOutput(callback)

    expect(api.player.onOutput).toHaveBeenCalledWith(callback)
    expect(result).toBe(unsubscribe)
  })
})
