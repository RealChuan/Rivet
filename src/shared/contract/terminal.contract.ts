import { z } from 'zod'
import { openTerminalRequestSchema, terminalBytesSchema } from '../schemas/ipc.js'
import { defineContract } from './define.js'
import { resultSchemaOf, voidResultSchema } from './schema.js'

/**
 * 终端：`open` / `close` 走请求响应，`write` / `resize` 走单向，
 * 输出与退出用事件下发——交互式字节流不适合 Result 信封。
 */
export const terminalContract = defineContract({
  'terminal.open': {
    args: [openTerminalRequestSchema],
    result: resultSchemaOf(z.object({ terminalId: z.string() })),
  },
  'terminal.close': {
    args: [z.string()],
    result: voidResultSchema,
  },
})

export const terminalOneWayContract = defineContract({
  'terminal.write': {
    args: [z.string(), terminalBytesSchema],
    result: z.void(),
  },
  'terminal.resize': {
    args: [z.string(), z.number().int().positive(), z.number().int().positive()],
    result: z.void(),
  },
})
