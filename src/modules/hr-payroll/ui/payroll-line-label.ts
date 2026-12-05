import type { PayrollLine } from '../domain/payroll'

/** Chuẩn hoá cả tên khoản ứng đã lưu ở các kỳ lương cũ. */
export function payrollLineLabel(line: PayrollLine) {
  return line.kind === 'advance' ? 'Ứng lương' : line.description
}
