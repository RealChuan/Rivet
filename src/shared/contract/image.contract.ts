import { z } from 'zod'
import { fileInfoSchema } from '../schemas/ipc.js'
import { defineContract } from './define.js'
import { resultSchemaOf, voidResultSchema } from './schema.js'

const imageBytesSchema = z.custom<Uint8Array>((value) => value instanceof Uint8Array)
const savedImageSchema = z.object({
  canceled: z.boolean(),
  filePath: z.string().optional(),
})

export const imageContract = defineContract({
  'image.getThumbnail': {
    args: [z.string(), fileInfoSchema],
    result: resultSchemaOf(z.custom<Uint8Array | null>()),
  },
  'image.putThumbnail': {
    args: [z.string(), fileInfoSchema, imageBytesSchema],
    result: voidResultSchema,
  },
  'image.setActive': {
    args: [z.string(), fileInfoSchema.nullable()],
    result: resultSchemaOf(z.object({ cached: z.boolean() })),
  },
  'image.saveAs': {
    args: [z.string(), fileInfoSchema],
    result: resultSchemaOf(savedImageSchema),
  },
})
