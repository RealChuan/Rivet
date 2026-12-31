import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_UI_FONT_FAMILY,
  FILE_VIEW_LAYOUT,
  FOLDER_ORDER,
  GROUP_BY,
  ICON_SIZE,
  ROW_DENSITY,
  SORT_FIELD,
  SORT_ORDER,
  TRANSFER_CONFIG,
  UI_FONT_SIZE,
} from '@shared/constants/index.js'
import {
  disposeSettings,
  flushSettings,
  getBookmarks,
  getConnectionSortOrder,
  getFileViewPreferences,
  getLastPaths,
  getPlayerSettings,
  getTransferSettings,
  getUiSettings,
  initializeSettings,
  setBookmarks,
  setConnectionSortOrder,
  setFileViewPreferences,
  setLastPaths,
  setPlayerSettings,
  setTransferSettings,
  setUiSettings,
} from './settings-repository.js'

describe('settings-repository', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rivet-settings-'))
    initializeSettings(dir)
  })

  afterEach(async () => {
    await disposeSettings()
    rmSync(dir, { recursive: true, force: true })
  })

  it('loads defaults and auto-detects the system language', async () => {
    const ui = getUiSettings()
    expect(ui.appearance).toBe('system')
    expect(ui.locale).toBe('zh-CN')
    expect(ui.closeBehavior).toBe('tray')
    expect(ui.fontFamily).toBe(DEFAULT_UI_FONT_FAMILY)
    expect(ui.minFontSize).toBe(UI_FONT_SIZE.DEFAULT)
    expect(getTransferSettings()).toMatchObject({
      maxUploadFolderConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
      maxDownloadFolderConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
    })

    expect(getLastPaths()).toEqual({})
    expect(getFileViewPreferences()).toEqual({})

    await flushSettings()

    const file = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as {
      schemaVersion: number
    }
    expect(file.schemaVersion).toBe(1)
  })

  it('persists ui, transfer and sortOrder', async () => {
    setUiSettings({
      appearance: 'dark',
      locale: 'en-US',
      showHiddenFiles: true,
      closeBehavior: 'quit',
      terminalFontSize: 16,
      fontFamily: 'Microsoft YaHei',
      minFontSize: 15,
    })
    setTransferSettings({
      maxUploadConcurrency: 8,
      maxDownloadConcurrency: 7,
      maxUploadFolderConcurrency: 9,
      maxDownloadFolderConcurrency: 11,
      maxUploadBytesPerSecond: 1024 * 1024,
      maxDownloadBytesPerSecond: 0,
    })
    setConnectionSortOrder(SORT_ORDER.DESC)
    await flushSettings()

    expect(getUiSettings()).toEqual({
      appearance: 'dark',
      locale: 'en-US',
      showHiddenFiles: true,
      closeBehavior: 'quit',
      terminalFontSize: 16,
      fontFamily: 'Microsoft YaHei',
      minFontSize: 15,
    })
    expect(getTransferSettings()).toEqual({
      maxUploadConcurrency: 8,
      maxDownloadConcurrency: 7,
      maxUploadFolderConcurrency: 9,
      maxDownloadFolderConcurrency: 11,
      maxUploadBytesPerSecond: 1024 * 1024,
      maxDownloadBytesPerSecond: 0,
    })
    expect(getConnectionSortOrder()).toBe(SORT_ORDER.DESC)
  })

  it('clamps minFontSize into MIN/MAX before writing', () => {
    setUiSettings({
      appearance: 'dark',
      locale: 'en-US',
      showHiddenFiles: true,
      closeBehavior: 'quit',
      terminalFontSize: 16,
      fontFamily: DEFAULT_UI_FONT_FAMILY,
      minFontSize: 99,
    })

    expect(getUiSettings().minFontSize).toBe(UI_FONT_SIZE.MAX)

    setUiSettings({
      appearance: 'dark',
      locale: 'en-US',
      showHiddenFiles: true,
      closeBehavior: 'quit',
      terminalFontSize: 16,
      fontFamily: DEFAULT_UI_FONT_FAMILY,
      minFontSize: 1,
    })

    expect(getUiSettings().minFontSize).toBe(UI_FONT_SIZE.MIN)
  })

  it('persists bookmarks per connection', () => {
    expect(setBookmarks({ c1: ['/a', '/b'] }).success).toBe(true)
    expect(getBookmarks()).toEqual({ c1: ['/a', '/b'] })
  })

  it('persists the last path per connection', () => {
    expect(setLastPaths({ c1: '/home/user/work' }).success).toBe(true)
    expect(getLastPaths()).toEqual({ c1: '/home/user/work' })
  })

  it('persists file view preferences per connection', () => {
    const preferences = {
      c1: {
        layout: FILE_VIEW_LAYOUT.ICONS,
        rowDensity: ROW_DENSITY.COMPACT,
        iconSize: ICON_SIZE.LARGE,
        sortBy: SORT_FIELD.SIZE,
        sortOrder: SORT_ORDER.DESC,
        folderOrder: FOLDER_ORDER.MIXED,
        groupBy: GROUP_BY.SORT,
      },
    }
    expect(setFileViewPreferences(preferences).success).toBe(true)
    expect(getFileViewPreferences()).toEqual(preferences)
  })

  it('clamps concurrency into MIN/MAX before writing', () => {
    const result = setTransferSettings({
      maxUploadConcurrency: 99,
      maxDownloadConcurrency: 0,
      maxUploadFolderConcurrency: 99,
      maxDownloadFolderConcurrency: 0,
      maxUploadBytesPerSecond: 0,
      maxDownloadBytesPerSecond: 0,
    })

    expect(result.success).toBe(true)
    expect(getTransferSettings()).toEqual({
      maxUploadConcurrency: 10,
      maxDownloadConcurrency: 1,
      maxUploadFolderConcurrency: TRANSFER_CONFIG.MAX_FOLDER_CONCURRENCY,
      maxDownloadFolderConcurrency: 1,
      maxUploadBytesPerSecond: 0,
      maxDownloadBytesPerSecond: 0,
    })
  })

  it('loads default player settings and normalizes writes', async () => {
    expect(getPlayerSettings()).toEqual({
      mpv: { path: '', args: [] },
      vlc: { path: '', args: [] },
      potplayer: { path: '', args: [] },
    })

    setPlayerSettings({
      mpv: { path: '  C:/mpv/mpv.exe  ', args: [' --hwdec=auto-safe ', '', '  '] },
      vlc: { path: '  C:/vlc/vlc.exe  ', args: [' --no-video-title-show '] },
      potplayer: { path: '  C:/PotPlayer/PotPlayerMini64.exe  ', args: [' /volume=80 '] },
    })

    expect(getPlayerSettings()).toEqual({
      mpv: { path: 'C:/mpv/mpv.exe', args: ['--hwdec=auto-safe'] },
      vlc: { path: 'C:/vlc/vlc.exe', args: ['--no-video-title-show'] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
    })

    await flushSettings()
    const saved = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as {
      player: {
        mpv: { path: string; args: string[] }
        vlc: { path: string; args: string[] }
        potplayer: { path: string; args: string[] }
      }
    }
    expect(saved.player).toEqual({
      mpv: { path: 'C:/mpv/mpv.exe', args: ['--hwdec=auto-safe'] },
      vlc: { path: 'C:/vlc/vlc.exe', args: ['--no-video-title-show'] },
      potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
    })
  })

  it('clamps speed limits into MIN/MAX before writing', () => {
    setTransferSettings({
      maxUploadConcurrency: 5,
      maxDownloadConcurrency: 5,
      maxUploadFolderConcurrency: 5,
      maxDownloadFolderConcurrency: 5,
      maxUploadBytesPerSecond: -1,
      maxDownloadBytesPerSecond: TRANSFER_CONFIG.MAX_SPEED_LIMIT * 2,
    })

    expect(getTransferSettings()).toMatchObject({
      maxUploadBytesPerSecond: 0,
      maxDownloadBytesPerSecond: TRANSFER_CONFIG.MAX_SPEED_LIMIT,
    })
  })
})
