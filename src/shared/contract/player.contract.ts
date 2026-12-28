import { z } from 'zod'
import { PLAYER_IDS } from '@shared/constants/index.js'
import { defineContract } from './define.js'
import { resultSchemaOf, voidResultSchema } from './schema.js'

const playerIdSchema = z.enum(PLAYER_IDS)

export const playerContract = defineContract({
  'player.play': {
    args: [playerIdSchema, z.string(), z.array(z.string()).min(1), z.string()],
    result: voidResultSchema,
  },
  'player.getPlayAddress': {
    args: [z.string(), z.string()],
    result: resultSchemaOf(z.string()),
  },
})
