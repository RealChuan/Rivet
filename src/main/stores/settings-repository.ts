import { app } from 'electron'
import path from 'node:path'
import {
  ERROR_CODE,
  SORT_ORDER,
  SUPPORTED_LANGUAGE,
  TERMINAL_FONT_SIZE,
  TRANSFER_CONFIG,
  UI_FONT_SIZE,
  type SortOrder,
  type SupportedLanguageLiteral,
} from '@shared/constants/index.js'
import {
  bookmarksSchema,
  defaultUiSettings,
  fileViewPreferencesMapSchema,
  lastPathsSchema,
  SETTINGS_SCHEMA_VERSION,
  settingsFileSchema,
  type SettingsFile,
} from '@shared/schemas/config.js'
import {
  createErrorInfo,
  err,
  type ErrorInfo,
  type FileViewPreferencesMap,
  ok,
  type PlayerConfig,
  type PlayerSettings,
  type Result,
  type TransferSettings,
  type UiSettings,
} from '@shared/types/index.js'
import { logger } from '../utils/index.js'
import { JsonStore } from './json-store.js'

let settingsStore: JsonStore<SettingsFile> | null = null

export function detectSystemLanguage(): SupportedLanguageLiteral {
  const locale = app.getLocale()
  return locale.toLowerCase().startsWith('zh') ? SUPPORTED_LANGUAGE.ZH_CN : SUPPORTED_LANGUAGE.EN_US
}

function defaultTransferSettings(): TransferSettings {
  return {
    maxUploadConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
    maxDownloadConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
    maxUploadFolderConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
    maxDownloadFolderConcurrency: TRANSFER_CONFIG.DEFAULT_CONCURRENCY,
    maxUploadBytesPerSecond: TRANSFER_CONFIG.DEFAULT_SPEED_LIMIT,
    maxDownloadBytesPerSecond: TRANSFER_CONFIG.DEFAULT_SPEED_LIMIT,
  }
}

function requireStore(): JsonStore<SettingsFile> {
  if (!settingsStore) {
    throw new Error('settings store is not initialized')
  }
  return settingsStore
}

export function initializeSettings(baseDir: string): void {
  settingsStore = new JsonStore<SettingsFile>({
    filePath: path.join(baseDir, 'settings.json'),
    schema: settingsFileSchema,
    createDefault: () => ({
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      ui: {
        ...defaultUiSettings,
        locale: detectSystemLanguage(),
      },
      transfer: defaultTransferSettings(),
      player: {
        mpv: { path: '', args: [] },
        vlc: { path: '', args: [] },
        potplayer: { path: '', args: [] },
      },
      connectionSortOrder: SORT_ORDER.NONE,
      bookmarks: {},
      lastPaths: {},
      fileViewPreferences: {},
    }),
  })
}

export function getUiSettings(): UiSettings {
  const ui = requireStore().get().ui
  if (ui.locale !== '') return ui

  const locale = detectSystemLanguage()
  requireStore().update((current) => ({ ...current, ui: { ...current.ui, locale } }))
  return { ...ui, locale }
}

export function setUiSettings(value: UiSettings): Result<void, ErrorInfo> {
  try {
    requireStore().update((current) => ({
      ...current,
      ui: {
        appearance: value.appearance,
        locale: value.locale,
        showHiddenFiles: value.showHiddenFiles,
        closeBehavior: value.closeBehavior,
        terminalFontSize: Math.min(
          TERMINAL_FONT_SIZE.MAX,
          Math.max(TERMINAL_FONT_SIZE.MIN, Math.round(value.terminalFontSize)),
        ),
        fontFamily: value.fontFamily,
        minFontSize: Math.min(
          UI_FONT_SIZE.MAX,
          Math.max(UI_FONT_SIZE.MIN, Math.round(value.minFontSize)),
        ),
      },
    }))
    return ok(undefined)
  } catch (error) {
    logger.catch(error, { action: 'set-ui-settings' })
    return err(createErrorInfo(ERROR_CODE.CONFIG_ERROR, 'Invalid UI settings value'))
  }
}

export function getBookmarks(): Record<string, string[]> {
  return requireStore().get().bookmarks
}

export function setBookmarks(value: Record<string, string[]>): Result<void, ErrorInfo> {
  const parsed = bookmarksSchema.safeParse(value)
  if (!parsed.success) {
    return err(createErrorInfo(ERROR_CODE.INVALID_CONFIG, 'Invalid bookmarks value'))
  }

  try {
    requireStore().update((current) => ({ ...current, bookmarks: parsed.data }))
    return ok(undefined)
  } catch (error) {
    logger.catch(error, { action: 'set-bookmarks' })
    return err(createErrorInfo(ERROR_CODE.CONFIG_ERROR, 'Failed to persist bookmarks'))
  }
}

export function getLastPaths(): Record<string, string> {
  return requireStore().get().lastPaths
}

export function setLastPaths(value: Record<string, string>): Result<void, ErrorInfo> {
  const parsed = lastPathsSchema.safeParse(value)
  if (!parsed.success) {
    return err(createErrorInfo(ERROR_CODE.INVALID_CONFIG, 'Invalid lastPaths value'))
  }

  try {
    requireStore().update((current) => ({ ...current, lastPaths: parsed.data }))
    return ok(undefined)
  } catch (error) {
    logger.catch(error, { action: 'set-last-paths' })
    return err(createErrorInfo(ERROR_CODE.CONFIG_ERROR, 'Failed to persist lastPaths'))
  }
}

export function getFileViewPreferences(): FileViewPreferencesMap {
  return requireStore().get().fileViewPreferences
}

export function setFileViewPreferences(value: FileViewPreferencesMap): Result<void, ErrorInfo> {
  const parsed = fileViewPreferencesMapSchema.safeParse(value)
  if (!parsed.success) {
    return err(createErrorInfo(ERROR_CODE.INVALID_CONFIG, 'Invalid file view preferences value'))
  }

  try {
    requireStore().update((current) => ({ ...current, fileViewPreferences: parsed.data }))
    return ok(undefined)
  } catch (error) {
    logger.catch(error, { action: 'set-file-view-preferences' })
    return err(createErrorInfo(ERROR_CODE.CONFIG_ERROR, 'Failed to persist file view preferences'))
  }
}

export function getTransferSettings(): TransferSettings {
  return requireStore().get().transfer
}

export function setTransferSettings(value: TransferSettings): Result<void, ErrorInfo> {
  const clamp = (n: number): number =>
    Math.min(TRANSFER_CONFIG.MAX_CONCURRENCY, Math.max(TRANSFER_CONFIG.MIN_CONCURRENCY, n))
  const clampFolder = (n: number): number =>
    Math.min(TRANSFER_CONFIG.MAX_FOLDER_CONCURRENCY, Math.max(TRANSFER_CONFIG.MIN_CONCURRENCY, n))
  const clampSpeed = (n: number): number =>
    Math.round(
      Math.min(TRANSFER_CONFIG.MAX_SPEED_LIMIT, Math.max(TRANSFER_CONFIG.MIN_SPEED_LIMIT, n)),
    )
  try {
    requireStore().update((current) => ({
      ...current,
      transfer: {
        maxUploadConcurrency: clamp(value.maxUploadConcurrency),
        maxDownloadConcurrency: clamp(value.maxDownloadConcurrency),
        maxUploadFolderConcurrency: clampFolder(value.maxUploadFolderConcurrency),
        maxDownloadFolderConcurrency: clampFolder(value.maxDownloadFolderConcurrency),
        maxUploadBytesPerSecond: clampSpeed(value.maxUploadBytesPerSecond),
        maxDownloadBytesPerSecond: clampSpeed(value.maxDownloadBytesPerSecond),
      },
    }))
    return ok(undefined)
  } catch (error) {
    logger.catch(error, { action: 'set-transfer-settings' })
    return err(createErrorInfo(ERROR_CODE.CONFIG_ERROR, 'Invalid transfer settings value'))
  }
}

export function getPlayerSettings(): PlayerSettings {
  return requireStore().get().player
}

function normalizePlayerConfig(config: PlayerConfig): PlayerConfig {
  return {
    path: config.path.trim(),
    args: config.args.map((arg) => arg.trim()).filter((arg) => arg.length > 0),
  }
}

export function setPlayerSettings(value: PlayerSettings): Result<void, ErrorInfo> {
  try {
    requireStore().update((current) => ({
      ...current,
      player: {
        mpv: normalizePlayerConfig(value.mpv),
        vlc: normalizePlayerConfig(value.vlc),
        potplayer: normalizePlayerConfig(value.potplayer),
      },
    }))
    return ok(undefined)
  } catch (error) {
    logger.catch(error, { action: 'set-player-settings' })
    return err(createErrorInfo(ERROR_CODE.CONFIG_ERROR, 'Invalid player settings value'))
  }
}

export function getConnectionSortOrder(): SortOrder {
  return requireStore().get().connectionSortOrder
}

export function setConnectionSortOrder(value: SortOrder): Result<void, ErrorInfo> {
  try {
    requireStore().update((current) => ({ ...current, connectionSortOrder: value }))
    return ok(undefined)
  } catch (error) {
    logger.catch(error, { action: 'set-connection-sort-order' })
    return err(createErrorInfo(ERROR_CODE.CONFIG_ERROR, 'Invalid sort order'))
  }
}

export async function flushSettings(): Promise<void> {
  await settingsStore?.flush()
}

export async function disposeSettings(): Promise<void> {
  await settingsStore?.dispose()
  settingsStore = null
}
