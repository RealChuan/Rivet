import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConnectionConfig, ConnectRequest, FileInfo } from '@shared/types/index.js'
import { configApi } from './config.js'
import { dialogApi } from './dialog.js'
import { playerApi } from './player.js'
import { protocolApi } from './protocol.js'
import { ApiError } from './result.js'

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
})
