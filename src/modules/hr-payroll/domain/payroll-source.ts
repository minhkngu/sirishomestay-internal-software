/** Trang sửa dữ liệu gốc của một dòng lương. Thưởng và điều chỉnh không có: hai khoản này sửa ngay ở bảng lương. */
export type PayrollSource = 'employee' | 'timesheet' | 'leaves' | 'overtime' | 'violations' | 'advances'

const SOURCE_OF_KIND: Record<string, PayrollSource> = {
  base: 'employee',
  fixed_allowance: 'employee',
  social_insurance: 'employee',
  shift: 'timesheet',
  overtime: 'overtime',
  unused_leave: 'leaves',
  extra_leave: 'leaves',
  holiday: 'timesheet',
  paid_leave: 'timesheet',
  unpaid_leave: 'timesheet',
  no_notice_penalty: 'timesheet',
  variance: 'timesheet',
  violation: 'violations',
  advance: 'advances',
}

export const payrollSource = (kind: string): PayrollSource | null => SOURCE_OF_KIND[kind] ?? null

export function payrollSourceHref(source: PayrollSource, employeeId: string, month: string): string {
  return source === 'employee' ? `/hr/${employeeId}` : `/hr/${source}?month=${month}`
}
