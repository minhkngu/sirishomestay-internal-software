import type { ZodError, ZodType } from 'zod'
import { ValidationError } from '@/domain/errors'

export function fieldErrorsOf(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) out[String(issue.path[0] ?? '_')] ??= issue.message
  return out
}

/** Parse đầu vào của service; lỗi đầu tiên thành ValidationError kèm tên trường. */
export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const res = schema.safeParse(input)
  if (res.success) return res.data
  const first = res.error.issues[0]
  const field = first?.path?.[0] ? String(first.path[0]) : undefined
  throw new ValidationError(first?.message ?? 'Dữ liệu không hợp lệ', field ? { [field]: first.message } : undefined)
}
