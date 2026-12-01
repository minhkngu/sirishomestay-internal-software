import { daysInMonth } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/
export function periodRange(period: string): [string, string] {
  if (!PERIOD_RE.test(period)) throw new ValidationError('Kỳ không hợp lệ')
  return [`${period}-01`, `${period}-${String(daysInMonth(period)).padStart(2, '0')}`]
}
