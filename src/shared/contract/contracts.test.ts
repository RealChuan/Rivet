import { describe, expect, it } from 'vitest'
import { appContract, appOneWayContract } from './app.contract.js'
import { clipboardContract } from './clipboard.contract.js'
import { configContract } from './config.contract.js'
import { dialogContract } from './dialog.contract.js'
import { eventsContract } from './events.contract.js'
import { hostKeyContract } from './hostkey.contract.js'
import { imageContract } from './image.contract.js'
import { invokeContract, oneWayContract } from './index.js'
import { playerContract } from './player.contract.js'
import { protocolContract } from './protocol.contract.js'
import { systemContract } from './system.contract.js'
import { terminalContract, terminalOneWayContract } from './terminal.contract.js'
import { transferContract } from './transfer.contract.js'
import { windowContract, windowOneWayContract } from './window.contract.js'

/**
 * 通道名是 `namespace.method`，与旧常量一一对应（旧的 `namespace:method` 已随
 * `shared/constants/ipc/` 一起删除）。这里逐个钉死，防止改名时静默丢失通道。
 */
describe('通道契约', () => {
  it('app 契约', () => {
    expect(Object.keys(appContract)).toEqual(['app.confirmClose'])
    expect(Object.keys(appOneWayContract)).toEqual(['app.setTheme', 'app.setLocale'])
  })

  it('clipboard 契约', () => {
    expect(Object.keys(clipboardContract)).toEqual(['clipboard.writeText', 'clipboard.readText'])
  })

  it('config 契约', () => {
    expect(Object.keys(configContract)).toEqual(['config.get', 'config.set'])
  })

  it('dialog 契约', () => {
    expect(Object.keys(dialogContract)).toEqual(['dialog.showOpenDialog', 'dialog.showSaveDialog'])
  })

  it('hostKey 契约', () => {
    expect(Object.keys(hostKeyContract)).toEqual(['hostKey.trust'])
  })

  it('image 契约', () => {
    expect(Object.keys(imageContract)).toEqual([
      'image.getThumbnail',
      'image.putThumbnail',
      'image.setActive',
      'image.saveAs',
    ])
  })

  it('protocol 契约', () => {
    expect(Object.keys(protocolContract)).toEqual([
      'protocol.connect',
      'protocol.disconnect',
      'protocol.listBuckets',
      'protocol.list',
      'protocol.stat',
      'protocol.systemInfo',
      'protocol.mkdir',
      'protocol.rename',
      'protocol.chmod',
      'protocol.delete',
      'protocol.deleteFast',
      'protocol.shareLink',
      'protocol.copy',
      'protocol.copyFast',
      'protocol.move',
      'protocol.cancel',
      'protocol.calculateFolderStats',
      'protocol.cancelCalculateFolderStats',
    ])
  })

  it('transfer 契约', () => {
    expect(Object.keys(transferContract)).toEqual([
      'transfer.add',
      'transfer.cancel',
      'transfer.cancelAll',
      'transfer.retry',
      'transfer.retryAll',
      'transfer.pause',
      'transfer.resume',
      'transfer.getTasks',
      'transfer.getConcurrency',
      'transfer.setConcurrency',
      'transfer.getFolderConcurrency',
      'transfer.setFolderConcurrency',
      'transfer.getSpeedLimit',
      'transfer.setSpeedLimit',
      'transfer.checkLocalFiles',
      'transfer.getLastDir',
      'transfer.setLastDir',
    ])
  })

  it('terminal 契约', () => {
    expect(Object.keys(terminalContract)).toEqual(['terminal.open', 'terminal.close'])
    expect(Object.keys(terminalOneWayContract)).toEqual(['terminal.write', 'terminal.resize'])
  })

  it('window 契约', () => {
    expect(Object.keys(windowContract)).toEqual(['window.getState'])
    expect(Object.keys(windowOneWayContract)).toEqual([
      'window.minimize',
      'window.toggleMaximize',
      'window.close',
    ])
  })

  it('system 契约', () => {
    expect(Object.keys(systemContract)).toEqual([
      'system.getTempDir',
      'system.getDownloadDir',
      'system.supportsGlass',
      'system.generateUuid',
      'system.getLogDir',
      'system.getCacheSize',
      'system.clearCache',
      'system.openLogDir',
    ])
  })

  it('player 契约', () => {
    expect(Object.keys(playerContract)).toEqual(['player.play', 'player.getPlayAddress'])
  })

  it('请求契约恰好是所有请求域之并集，无重复无遗漏', () => {
    const union = [
      ...Object.keys(appContract),
      ...Object.keys(clipboardContract),
      ...Object.keys(configContract),
      ...Object.keys(dialogContract),
      ...Object.keys(hostKeyContract),
      ...Object.keys(imageContract),
      ...Object.keys(playerContract),
      ...Object.keys(protocolContract),
      ...Object.keys(systemContract),
      ...Object.keys(terminalContract),
      ...Object.keys(transferContract),
      ...Object.keys(windowContract),
    ]

    expect(Object.keys(invokeContract).sort()).toEqual(union.sort())
    expect(new Set(union).size).toBe(union.length)
    expect(Object.keys(invokeContract).some((channel) => channel in oneWayContract)).toBe(false)
  })

  it('单向契约恰好是 app、terminal 与 window 的并集', () => {
    expect(Object.keys(oneWayContract).sort()).toEqual(
      [
        ...Object.keys(appOneWayContract),
        ...Object.keys(terminalOneWayContract),
        ...Object.keys(windowOneWayContract),
      ].sort(),
    )
  })

  it('事件通道名与请求通道同构', () => {
    expect(Object.keys(eventsContract)).toEqual([
      'protocol.sessionDisconnected',
      'protocol.folderStatsProgress',
      'player.output',
      'transfer.tasksEnqueued',
      'transfer.progress',
      'transfer.tasksCompleted',
      'transfer.tasksFailed',
      'transfer.tasksStatusChanged',
      'transfer.tasksRemoved',
      'terminal.data',
      'terminal.exit',
      'app.closeRequested',
      'app.cleanupStarted',
      'window.stateChanged',
    ])
  })
})
