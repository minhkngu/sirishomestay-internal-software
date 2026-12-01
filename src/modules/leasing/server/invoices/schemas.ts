import { z } from 'zod'
import { ValidationError } from '@/domain/errors'

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input)
  if (!r.success) throw new ValidationError(r.error.issues[0].message)
  return r.data
}
