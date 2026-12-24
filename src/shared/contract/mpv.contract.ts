import { z } from 'zod'
import { defineContract } from './define.js'
import { resultSchemaOf, voidResultSchema } from './schema.js'

export const mpvContract = defineContract({
  'mpv.play': {
    args: [z.string(), z.array(z.string()).min(1), z.string()],
    result: voidResultSchema,
  },
  'mpv.getPlayAddress': {
    args: [z.string(), z.string()],
    result: resultSchemaOf(z.string()),
  },
})
