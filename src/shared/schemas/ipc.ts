import { z } from 'zod'
import {
  CONFLICT_ACTION,
  FILE_TYPE,
  LAST_DIR_KEY,
  OPERATION_STATUS,
  PROTOCOL,
  SCHEME,
  TRANSFER_DIRECTION,
} from '../constants/index.js'
import { isErrorCode, type ErrorCode } from '../domain/error.js'

const protocolValues = [PROTOCOL.SFTP, PROTOCOL.SMB, PROTOCOL.WEBDAV, PROTOCOL.S3] as const
const authKindValues = ['password', 'privateKey', 'agent', 'accessKey'] as const
const schemeValues = [SCHEME.HTTP, SCHEME.HTTPS] as const
const fileTypeValues = [FILE_TYPE.FILE, FILE_TYPE.DIRECTORY] as const
const directionValues = [TRANSFER_DIRECTION.UPLOAD, TRANSFER_DIRECTION.DOWNLOAD] as const
const conflictActionValues = [
  CONFLICT_ACTION.SKIP,
  CONFLICT_ACTION.OVERWRITE,
  CONFLICT_ACTION.KEEP_BOTH,
] as const
const lastDirKeyValues = [LAST_DIR_KEY.UPLOAD, LAST_DIR_KEY.DOWNLOAD] as const
const operationStatusValues = [
  OPERATION_STATUS.WAITING,
  OPERATION_STATUS.RUNNING,
  OPERATION_STATUS.COMPLETED,
  OPERATION_STATUS.FAILED,
  OPERATION_STATUS.CANCELLED,
  OPERATION_STATUS.PAUSED,
] as const

const nonNegative = z.number().finite().nonnegative()
const timestamp = z.number().finite().nonnegative()

export const connectionConfigSchema = z.object({
  id: z.string().min(1).max(256),
  name: z.string().max(1024),
  protocol: z.enum(protocolValues),
  host: z.string().min(1).max(4096),
  port: z.number().int().min(1).max(65535),
  username: z.string().max(1024),
  authKind: z.enum(authKindValues).optional(),
  privateKeyPath: z.string().max(32768).optional(),
  agentPath: z.string().max(32768).optional(),
  secretRef: z.string().max(256).optional(),
  share: z.string().max(1024).optional(),
  domain: z.string().max(1024).optional(),
  basePath: z.string().max(32768).optional(),
  scheme: z.enum(schemeValues).optional(),
  rejectUnauthorized: z.boolean().optional(),
  bucket: z.string().max(1024).optional(),
  region: z.string().max(256).optional(),
  pathStyle: z.boolean().optional(),
  askPasswordOnConnect: z.boolean().optional(),
})

export const connectionDraftSchema = connectionConfigSchema.omit({
  id: true,
  secretRef: true,
  askPasswordOnConnect: true,
})

export const connectRequestSchema = z.object({
  connection: connectionConfigSchema,
  secret: z.string().max(65536).optional(),
  saveSecret: z.boolean().optional(),
})

export const listBucketsRequestSchema = z.object({
  connection: connectionDraftSchema,
  connectionId: z.string().min(1).max(256).optional(),
  secret: z.string().max(65536).optional(),
})

export const fileInfoSchema = z.object({
  name: z.string().max(32768),
  type: z.enum(fileTypeValues),
  size: nonNegative,
  modifyTime: z.number().finite(),
  permissions: z.string().optional(),
  mode: z.number().int().min(0).max(0o177777).optional(),
  owner: z.string().optional(),
  absolutePath: z.string().max(32768),
  isHidden: z.boolean(),
})

export const operationStatusSchema = z.enum(operationStatusValues)
export const transferDirectionSchema = z.enum(directionValues)
export const lastDirKeySchema = z.enum(lastDirKeyValues)
export const conflictActionSchema = z.enum(conflictActionValues)

export const transferTaskSchema = z.object({
  id: z.string().min(1).max(512),
  sessionId: z.string().min(1).max(512),
  direction: transferDirectionSchema,
  localPath: z.string().max(32768),
  localDir: z.string().max(32768).optional(),
  remotePath: z.string().max(32768),
  itemName: z.string().max(32768),
  itemType: z.enum(fileTypeValues),
  status: operationStatusSchema,
  conflictAction: conflictActionSchema.optional(),
  renamedName: z.string().max(32768).optional(),
  fileSize: nonNegative,
  transferredSize: nonNegative,
  speed: nonNegative.optional(),
  createdAt: z.number().finite(),
  startedAt: timestamp.optional(),
  errorMessage: z.string().optional(),
  errorCode: z.custom<ErrorCode>(isErrorCode).optional(),
  totalFileCount: z.number().int().nonnegative().optional(),
  completedFileCount: z.number().int().nonnegative().optional(),
  activeFileCount: z.number().int().nonnegative().optional(),
  waitingFileCount: z.number().int().nonnegative().optional(),
  scanCompleted: z.boolean().optional(),
  resolvedLocalPath: z.string().max(32768).optional(),
  resumeDownload: z.boolean().optional(),
})

export const localFileInfoSchema = z.object({
  name: z.string().max(32768),
  size: nonNegative,
  type: z.enum(fileTypeValues),
})

export const openTerminalRequestSchema = z.object({
  terminalId: z.string().min(1).max(256),
  sessionId: z.string().min(1).max(256),
  cols: z.number().int().min(1).max(2000),
  rows: z.number().int().min(1).max(2000),
  cwd: z.string().max(32768).optional(),
})

export const terminalBytesSchema = z.custom<Uint8Array>(
  (value) => value instanceof Uint8Array && value.byteLength <= 1024 * 1024,
)
