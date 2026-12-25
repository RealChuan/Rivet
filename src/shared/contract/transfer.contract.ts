import { z } from 'zod'
import { MAX_LIST_ENTRIES } from '../constants/protocol.js'
import {
  lastDirKeySchema,
  localFileInfoSchema,
  transferDirectionSchema,
  transferTaskSchema,
} from '../schemas/ipc.js'
import { defineContract } from './define.js'
import { resultSchemaOf, voidResultSchema } from './schema.js'

/**
 * 所有通道统一返回 `Result` 信封：成功带 value，失败带 AppError。
 * 不一致的返回形状会让渲染层在失败路径上直接 TypeError。
 */
export const transferContract = defineContract({
  'transfer.add': {
    args: [z.array(transferTaskSchema).max(MAX_LIST_ENTRIES)],
    result: resultSchemaOf(
      z.object({
        added: z.array(transferTaskSchema),
        duplicates: z.array(transferTaskSchema),
      }),
    ),
  },
  'transfer.cancel': { args: [z.string()], result: voidResultSchema },
  'transfer.cancelAll': {
    args: [z.string().optional(), transferDirectionSchema.optional()],
    result: voidResultSchema,
  },
  'transfer.retry': { args: [z.string()], result: voidResultSchema },
  'transfer.retryAll': { args: [z.string().optional()], result: voidResultSchema },
  'transfer.pause': { args: [z.string()], result: voidResultSchema },
  'transfer.resume': { args: [z.string()], result: voidResultSchema },
  'transfer.getTasks': {
    args: [z.string().optional()],
    result: resultSchemaOf(z.array(transferTaskSchema)),
  },
  'transfer.getConcurrency': {
    args: [transferDirectionSchema],
    result: resultSchemaOf(z.number()),
  },
  'transfer.setConcurrency': {
    args: [z.number(), transferDirectionSchema],
    result: voidResultSchema,
  },
  /** 文件夹子文件的在途数，与任务级并发独立。 */
  'transfer.getFolderConcurrency': {
    args: [transferDirectionSchema],
    result: resultSchemaOf(z.number()),
  },
  'transfer.setFolderConcurrency': {
    args: [z.number(), transferDirectionSchema],
    result: voidResultSchema,
  },
  /** 方向限速，单位字节/秒；`0` 表示不限速。 */
  'transfer.getSpeedLimit': {
    args: [transferDirectionSchema],
    result: resultSchemaOf(z.number()),
  },
  'transfer.setSpeedLimit': {
    args: [z.number(), transferDirectionSchema],
    result: voidResultSchema,
  },
  'transfer.checkLocalFiles': {
    args: [z.string()],
    result: resultSchemaOf(z.array(localFileInfoSchema)),
  },
  'transfer.getLastDir': {
    args: [lastDirKeySchema],
    result: resultSchemaOf(z.string().nullable()),
  },
  'transfer.setLastDir': { args: [lastDirKeySchema, z.string()], result: voidResultSchema },
})
