import { formatDateVN } from '@/domain/dates'
import type { PayrollLine } from '../domain/payroll'

/** Chuẩn hoá cả tên khoản ứng đã lưu ở các kỳ lương cũ. */
export function payrollLineLabel(line: PayrollLine) {
  if (line.kind !== 'advance') return line.description
  return line.paidOn ? `Ứng lương ngày ${formatDateVN(line.paidOn)}` : 'Ứng lương'
}
