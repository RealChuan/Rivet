import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  FILE_VIEW_LAYOUT,
  FOLDER_ORDER,
  GROUP_BY,
  ICON_SIZE,
  ROW_DENSITY,
  SORT_FIELD,
  SORT_ORDER,
  STORE_KEY,
} from '@shared/constants/index.js'
import { getConfigurationValue, setConfigurationValue } from './config-facade.js'
import { disposeStores, initializeStores } from './index.js'

describe('config-facade', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rivet-config-'))
    initializeStores(dir)
  })

  afterEach(async () => {
    await disposeStores()
    rmSync(dir, { recursive: true, force: true })
  })

  it('reads ui, transfer, connections and sortOrder', () => {
    expect(getConfigurationValue(STORE_KEY.UI).success).toBe(true)
    expect(getConfigurationValue(STORE_KEY.TRANSFER).success).toBe(true)
    expect(getConfigurationValue(STORE_KEY.CONNECTIONS)).toEqual({
      success: true,
      value: [],
      error: null,
    })
    expect(getConfigurationValue(STORE_KEY.CONNECTION_SORT_ORDER)).toEqual({
      success: true,
      value: SORT_ORDER.NONE,
      error: null,
    })
  })

  it('rejects unknown keys and invalid values', () => {
    expect(getConfigurationValue('nope').success).toBe(false)
    expect(setConfigurationValue(STORE_KEY.UI, { appearance: 'neon' }).success).toBe(false)
    expect(setConfigurationValue(STORE_KEY.CONNECTIONS, {}).success).toBe(false)
    expect(setConfigurationValue(STORE_KEY.LAST_PATHS, { c1: 1 }).success).toBe(false)
    expect(
      setConfigurationValue(STORE_KEY.FILE_VIEW_PREFERENCES, { c1: { layout: 'grid' } }).success,
    ).toBe(false)
    expect(
      setConfigurationValue(STORE_KEY.FILE_VIEW_PREFERENCES, {
        c1: {
          layout: FILE_VIEW_LAYOUT.ICONS,
          rowDensity: ROW_DENSITY.STANDARD,
          iconSize: ICON_SIZE.MEDIUM,
          sortBy: SORT_FIELD.NAME,
          sortOrder: SORT_ORDER.ASC,
          folderOrder: FOLDER_ORDER.FOLLOW,
        },
      }).success,
    ).toBe(false)
  })

  it('reads default player settings and rejects invalid player values', () => {
    expect(getConfigurationValue(STORE_KEY.PLAYER)).toEqual({
      success: true,
      value: {
        mpv: { path: '', args: [] },
        vlc: { path: '', args: [] },
        potplayer: { path: '', args: [] },
      },
      error: null,
    })
    expect(setConfigurationValue(STORE_KEY.PLAYER, { mpv: { path: 1, args: [] } }).success).toBe(
      false,
    )
    expect(
      setConfigurationValue(STORE_KEY.PLAYER, {
        mpv: { path: '', args: 'bad' },
        vlc: { path: '', args: [] },
        potplayer: { path: '', args: [] },
      }).success,
    ).toBe(false)
  })

  it('round-trips normalized player settings', () => {
    expect(
      setConfigurationValue(STORE_KEY.PLAYER, {
        mpv: { path: ' /usr/bin/mpv ', args: [' --hwdec=auto-safe ', '', '  '] },
        vlc: { path: ' /usr/bin/vlc ', args: [' --no-video-title-show '] },
        potplayer: { path: ' C:/PotPlayer/PotPlayerMini64.exe ', args: [' /volume=80 '] },
      }).success,
    ).toBe(true)
    expect(getConfigurationValue(STORE_KEY.PLAYER)).toEqual({
      success: true,
      value: {
        mpv: { path: '/usr/bin/mpv', args: ['--hwdec=auto-safe'] },
        vlc: { path: '/usr/bin/vlc', args: ['--no-video-title-show'] },
        potplayer: { path: 'C:/PotPlayer/PotPlayerMini64.exe', args: ['/volume=80'] },
      },
      error: null,
    })
  })

  it('round-trips the last path per connection', () => {
    expect(setConfigurationValue(STORE_KEY.LAST_PATHS, { c1: '/home/user/work' }).success).toBe(
      true,
    )
    expect(getConfigurationValue(STORE_KEY.LAST_PATHS)).toEqual({
      success: true,
      value: { c1: '/home/user/work' },
      error: null,
    })
  })

  it('round-trips file view preferences per connection', () => {
    const preferences = {
      c1: {
        layout: FILE_VIEW_LAYOUT.ICONS,
        rowDensity: ROW_DENSITY.COMFORTABLE,
        iconSize: ICON_SIZE.SMALL,
        sortBy: SORT_FIELD.MODIFY_TIME,
        sortOrder: SORT_ORDER.DESC,
        folderOrder: FOLDER_ORDER.MIXED,
        groupBy: GROUP_BY.SORT,
      },
    }
    expect(setConfigurationValue(STORE_KEY.FILE_VIEW_PREFERENCES, preferences).success).toBe(true)
    expect(getConfigurationValue(STORE_KEY.FILE_VIEW_PREFERENCES)).toEqual({
      success: true,
      value: preferences,
      error: null,
    })
  })
})
