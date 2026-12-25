import { z } from 'zod'
import type { OperationResult, SystemInfo } from '../types/index.js'
import { SHARE_LINK_MAX_TTL_SECONDS } from '../constants/protocol.js'
import { appErrorSchema } from '../domain/error.js'
import { connectRequestSchema, fileInfoSchema, listBucketsRequestSchema } from '../schemas/ipc.js'
import { defineContract } from './define.js'
import { resultSchemaOf, voidResultSchema } from './schema.js'

const operationResultSchema = z.custom<OperationResult>()
const systemInfoSchema = z.custom<SystemInfo>()
const batchFailureSchema = z.object({
  path: z.string(),
  error: appErrorSchema,
})
const batchResultSchema = resultSchemaOf(z.array(batchFailureSchema))
const copyMoveItemSchema = z.object({
  file: fileInfoSchema,
  targetPath: z.string(),
})

/**
 * `requestId` 只作为请求参数存在：渲染层用它把 AbortSignal 桥接成主进程取消，
 * 响应一律是 `Result` 信封，不再回传 requestId。
 */
export const protocolContract = defineContract({
  'protocol.connect': {
    args: [connectRequestSchema, z.string().optional()],
    result: resultSchemaOf(operationResultSchema),
  },
  'protocol.disconnect': {
    args: [z.string(), z.string().optional()],
    result: voidResultSchema,
  },
  'protocol.listBuckets': {
    args: [listBucketsRequestSchema],
    result: resultSchemaOf(z.array(z.string())),
  },
  /**
   * `limit` 是本次列举的上限（默认 `MAX_LIST_ENTRIES`）：「加载更多」用一个更大的值重列，
   * 保持无状态，排序与过滤始终看到同一份完整结果。
   */
  'protocol.list': {
    args: [z.string(), z.string(), z.string().optional(), z.number().int().positive().optional()],
    result: resultSchemaOf(z.array(fileInfoSchema)),
  },
  'protocol.stat': {
    args: [z.string(), z.string(), z.string().optional()],
    result: resultSchemaOf(fileInfoSchema),
  },
  /** 只有 SFTP 会话提供系统信息。 */
  'protocol.systemInfo': {
    args: [z.string()],
    result: resultSchemaOf(systemInfoSchema),
  },
  'protocol.mkdir': {
    args: [z.string(), z.string(), z.string().optional()],
    result: voidResultSchema,
  },
  'protocol.rename': {
    args: [z.string(), fileInfoSchema, z.string(), z.string().optional()],
    result: voidResultSchema,
  },
  /** `mode` 是完整权限位（含 setuid/setgid/sticky），上限 0o7777。 */
  'protocol.chmod': {
    args: [z.string(), fileInfoSchema, z.number().int().min(0).max(0o7777), z.string().optional()],
    result: voidResultSchema,
  },
  'protocol.delete': {
    args: [z.string(), z.array(fileInfoSchema), z.string().optional()],
    result: batchResultSchema,
  },
  /** 仅 SFTP 目录：显式走服务端 `rm -rf`，命令不可用时返回 `NOT_SUPPORTED`。 */
  'protocol.deleteFast': {
    args: [z.string(), fileInfoSchema, z.string().optional()],
    result: voidResultSchema,
  },
  /** 分享直链，有效期上限七天（S3 限制）。 */
  'protocol.shareLink': {
    args: [z.string(), fileInfoSchema, z.number().int().positive().max(SHARE_LINK_MAX_TTL_SECONDS)],
    result: resultSchemaOf(z.string()),
  },
  'protocol.copy': {
    args: [z.string(), z.array(copyMoveItemSchema), z.string().optional()],
    result: batchResultSchema,
  },
  /** 仅 SFTP：显式走服务端 `cp -a`，命令不可用时返回 `NOT_SUPPORTED`。 */
  'protocol.copyFast': {
    args: [z.string(), z.array(copyMoveItemSchema), z.string().optional()],
    result: batchResultSchema,
  },
  'protocol.move': {
    args: [z.string(), z.array(copyMoveItemSchema), z.string().optional()],
    result: batchResultSchema,
  },
  'protocol.cancel': { args: [z.string()], result: z.void() },
  'protocol.calculateFolderStats': {
    args: [z.string(), z.string()],
    result: resultSchemaOf(z.void()),
  },
  'protocol.cancelCalculateFolderStats': { args: [z.string()], result: z.void() },
})
