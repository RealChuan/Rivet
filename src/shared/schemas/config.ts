import { z } from 'zod'
import type { UiSettings } from '@shared/types/settings.js'
import {
  CLOSE_BEHAVIOR,
  DEFAULT_THEME_VALUE,
  DEFAULT_UI_FONT_FAMILY,
  FILE_VIEW_LAYOUT_VALUES,
  FOLDER_ORDER_VALUES,
  GROUP_BY_VALUES,
  ICON_SIZE_VALUES,
  PROTOCOL,
  ROW_DENSITY_VALUES,
  SORT_DIRECTION_VALUES,
  SORT_FIELD_VALUES,
  SORT_ORDER_VALUES,
  SUPPORTED_LANGUAGE,
  TERMINAL_FONT_SIZE,
  THEME,
  TRANSFER_CONFIG,
  UI_FONT_SIZE,
} from '@shared/constants/index.js'

export const SETTINGS_SCHEMA_VERSION = 1
export const CONNECTIONS_SCHEMA_VERSION = 1
export const KNOWN_HOSTS_SCHEMA_VERSION = 1

const themeValues = [THEME.LIGHT, THEME.DARK, THEME.SYSTEM] as const
const localeValues = [SUPPORTED_LANGUAGE.ZH_CN, SUPPORTED_LANGUAGE.EN_US, ''] as const
const protocolValues = [PROTOCOL.SFTP, PROTOCOL.SMB, PROTOCOL.WEBDAV, PROTOCOL.S3] as const
const schemeValues = ['http', 'https'] as const
const authKindValues = ['password', 'privateKey', 'agent', 'accessKey'] as const
const closeBehaviorValues = [CLOSE_BEHAVIOR.TRAY, CLOSE_BEHAVIOR.QUIT] as const

export const themeSchema = z.enum(themeValues)
export const localeSchema = z.enum(localeValues)
export const sortOrderSchema = z.enum(SORT_ORDER_VALUES)

export const closeBehaviorSchema = z.enum(closeBehaviorValues)

export const fileViewPreferencesSchema = z.object({
  layout: z.enum(FILE_VIEW_LAYOUT_VALUES),
  rowDensity: z.enum(ROW_DENSITY_VALUES),
  iconSize: z.enum(ICON_SIZE_VALUES),
  sortBy: z.enum(SORT_FIELD_VALUES),
  sortOrder: z.enum(SORT_DIRECTION_VALUES),
  folderOrder: z.enum(FOLDER_ORDER_VALUES),
  groupBy: z.enum(GROUP_BY_VALUES),
})

export const fileViewPreferencesMapSchema = z.record(z.string(), fileViewPreferencesSchema)

export const uiSettingsSchema = z.object({
  appearance: themeSchema,
  locale: localeSchema,
  showHiddenFiles: z.boolean(),
  closeBehavior: closeBehaviorSchema,
  terminalFontSize: z.number().int().min(TERMINAL_FONT_SIZE.MIN).max(TERMINAL_FONT_SIZE.MAX),
  fontFamily: z.string().min(1),
  minFontSize: z.number().int().min(UI_FONT_SIZE.MIN).max(UI_FONT_SIZE.MAX),
})

export const defaultUiSettings: UiSettings = {
  appearance: DEFAULT_THEME_VALUE,
  locale: '',
  showHiddenFiles: false,
  closeBehavior: CLOSE_BEHAVIOR.TRAY,
  terminalFontSize: TERMINAL_FONT_SIZE.DEFAULT,
  fontFamily: DEFAULT_UI_FONT_FAMILY,
  minFontSize: UI_FONT_SIZE.DEFAULT,
}

/** 书签：connectionId → 该连接下已加书签的远端目录。 */
export const bookmarksSchema = z.record(z.string(), z.array(z.string()))

/** 最后停留目录：connectionId → 远端路径。 */
export const lastPathsSchema = z.record(z.string(), z.string())
export const transferSettingsSchema = z.object({
  maxUploadConcurrency: z
    .number()
    .int()
    .min(TRANSFER_CONFIG.MIN_CONCURRENCY)
    .max(TRANSFER_CONFIG.MAX_CONCURRENCY),
  maxDownloadConcurrency: z
    .number()
    .int()
    .min(TRANSFER_CONFIG.MIN_CONCURRENCY)
    .max(TRANSFER_CONFIG.MAX_CONCURRENCY),
  maxUploadFolderConcurrency: z
    .number()
    .int()
    .min(TRANSFER_CONFIG.MIN_CONCURRENCY)
    .max(TRANSFER_CONFIG.MAX_FOLDER_CONCURRENCY),
  maxDownloadFolderConcurrency: z
    .number()
    .int()
    .min(TRANSFER_CONFIG.MIN_CONCURRENCY)
    .max(TRANSFER_CONFIG.MAX_FOLDER_CONCURRENCY),
  maxUploadBytesPerSecond: z
    .number()
    .int()
    .min(TRANSFER_CONFIG.MIN_SPEED_LIMIT)
    .max(TRANSFER_CONFIG.MAX_SPEED_LIMIT),
  maxDownloadBytesPerSecond: z
    .number()
    .int()
    .min(TRANSFER_CONFIG.MIN_SPEED_LIMIT)
    .max(TRANSFER_CONFIG.MAX_SPEED_LIMIT),
})

const playerConfigSchema = z.object({
  path: z.string(),
  args: z.array(z.string()),
})

export const playerSettingsSchema = z.object({
  mpv: playerConfigSchema,
  vlc: playerConfigSchema,
  potplayer: playerConfigSchema,
})

export const connectionSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  protocol: z.enum(protocolValues),
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  username: z.string(),
  authKind: z.enum(authKindValues),
  privateKeyPath: z.string().optional(),
  agentPath: z.string().optional(),
  secretRef: z.string().optional(),
  share: z.string().optional(),
  domain: z.string().optional(),
  basePath: z.string().optional(),
  scheme: z.enum(schemeValues).optional(),
  rejectUnauthorized: z.boolean().optional(),
  bucket: z.string().optional(),
  region: z.string().optional(),
  pathStyle: z.boolean().optional(),
})

export const settingsFileSchema = z.object({
  schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION),
  ui: uiSettingsSchema,
  transfer: transferSettingsSchema,
  player: playerSettingsSchema,
  connectionSortOrder: sortOrderSchema,
  bookmarks: bookmarksSchema,
  lastPaths: lastPathsSchema,
  fileViewPreferences: fileViewPreferencesMapSchema,
})

export const connectionsFileSchema = z.object({
  schemaVersion: z.literal(CONNECTIONS_SCHEMA_VERSION),
  connections: z.array(connectionSchema),
  secrets: z.record(z.string(), z.string()),
})

export const knownHostSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  algorithm: z.string().min(1),
  fingerprint: z.string().min(1),
  createdAt: z.number(),
})

export const knownHostsFileSchema = z.object({
  schemaVersion: z.literal(KNOWN_HOSTS_SCHEMA_VERSION),
  hosts: z.array(knownHostSchema),
})

export type SettingsFile = z.infer<typeof settingsFileSchema>
export type ConnectionsFile = z.infer<typeof connectionsFileSchema>
export type KnownHostsFile = z.infer<typeof knownHostsFileSchema>
export type ConnectionRecord = z.infer<typeof connectionSchema>
