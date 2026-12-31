import { ERROR_CODE, STORE_KEY } from '@shared/constants/index.js'
import {
  bookmarksSchema,
  connectionsFileSchema,
  fileViewPreferencesMapSchema,
  lastPathsSchema,
  playerSettingsSchema,
  transferSettingsSchema,
  uiSettingsSchema,
} from '@shared/schemas/config.js'
import { createErrorInfo, err, type ErrorInfo, ok, type Result } from '@shared/types/index.js'
import { getConnections, replaceConnections } from './connections-repository.js'
import {
  getBookmarks,
  getConnectionSortOrder,
  getFileViewPreferences,
  getLastPaths,
  getPlayerSettings,
  getTransferSettings,
  getUiSettings,
  setBookmarks,
  setConnectionSortOrder,
  setFileViewPreferences,
  setLastPaths,
  setPlayerSettings,
  setTransferSettings,
  setUiSettings,
} from './settings-repository.js'

export function getConfigurationValue(key: string): Result<unknown, ErrorInfo> {
  switch (key) {
    case STORE_KEY.UI:
      return ok(getUiSettings())
    case STORE_KEY.TRANSFER:
      return ok(getTransferSettings())
    case STORE_KEY.CONNECTIONS:
      return ok(getConnections())
    case STORE_KEY.CONNECTION_SORT_ORDER:
      return ok(getConnectionSortOrder())
    case STORE_KEY.BOOKMARKS:
      return ok(getBookmarks())
    case STORE_KEY.LAST_PATHS:
      return ok(getLastPaths())
    case STORE_KEY.PLAYER:
      return ok(getPlayerSettings())
    case STORE_KEY.FILE_VIEW_PREFERENCES:
      return ok(getFileViewPreferences())
    default:
      return invalid(`Unknown config key: ${key}`)
  }
}

export function setConfigurationValue(key: string, value: unknown): Result<void, ErrorInfo> {
  switch (key) {
    case STORE_KEY.UI: {
      const parsed = uiSettingsSchema.safeParse(value)
      if (!parsed.success) return invalid('Invalid UI settings value')
      return setUiSettings(parsed.data)
    }
    case STORE_KEY.TRANSFER: {
      const parsed = transferSettingsSchema.safeParse(value)
      if (!parsed.success) return invalid('Invalid transfer settings value')
      return setTransferSettings(parsed.data)
    }
    case STORE_KEY.CONNECTIONS: {
      const parsed = connectionsFileSchema.shape.connections.safeParse(value)
      if (!parsed.success) return invalid('Invalid connection list')
      return replaceConnections(parsed.data)
    }
    case STORE_KEY.CONNECTION_SORT_ORDER:
      if (value !== 'none' && value !== 'asc' && value !== 'desc') {
        return invalid('Invalid sort order')
      }
      return setConnectionSortOrder(value)
    case STORE_KEY.BOOKMARKS: {
      const parsed = bookmarksSchema.safeParse(value)
      if (!parsed.success) return invalid('Invalid bookmarks value')
      return setBookmarks(parsed.data)
    }
    case STORE_KEY.LAST_PATHS: {
      const parsed = lastPathsSchema.safeParse(value)
      if (!parsed.success) return invalid('Invalid lastPaths value')
      return setLastPaths(parsed.data)
    }
    case STORE_KEY.PLAYER: {
      const parsed = playerSettingsSchema.safeParse(value)
      if (!parsed.success) return invalid('Invalid player settings value')
      return setPlayerSettings(parsed.data)
    }
    case STORE_KEY.FILE_VIEW_PREFERENCES: {
      const parsed = fileViewPreferencesMapSchema.safeParse(value)
      if (!parsed.success) return invalid('Invalid file view preferences value')
      return setFileViewPreferences(parsed.data)
    }
    default:
      return invalid(`Unknown config key: ${key}`)
  }
}

function invalid(message: string): Result<never, ErrorInfo> {
  return err(createErrorInfo(ERROR_CODE.INVALID_CONFIG, message))
}
