/** Gom các dòng lương thành bảy cột của bảng lương; tổng bảy cột bằng số còn trả. */
export type PayrollColumns = {
  work: number
  allowance: number
  overtime: number
  bonus: number
  adjustment: number
  deduction: number
  insurance: number
  advance: number
  reimbursement: number
}

const COLUMN_OF_KIND: Record<string, keyof PayrollColumns> = {
  base: 'work',
  shift: 'work',
  holiday: 'work',
  paid_leave: 'work',
  // Buồng phòng theo số ngày nghỉ mỗi tháng: cộng ngày chưa nghỉ, trừ ngày nghỉ vượt.
  unused_leave: 'work',
  extra_leave: 'work',
  // Phụ cấp lấy từ mức lương trong hồ sơ; khoản `allowance` ghi tay là điều chỉnh (cộng hoặc trừ).
  fixed_allowance: 'allowance',
  allowance: 'adjustment',
  overtime: 'overtime',
  // Thưởng ghi tay.
  bonus: 'bonus',
  unpaid_leave: 'deduction',
  variance: 'deduction',
  violation: 'deduction',
  no_notice_penalty: 'deduction',
  social_insurance: 'insurance',
  advance: 'advance',
  staff_reimbursement: 'reimbursement',
}

export const payrollColumnOf = (kind: string): keyof PayrollColumns | undefined => COLUMN_OF_KIND[kind]

export function toPayrollColumns(lines: { kind: string; amount: number }[]): PayrollColumns {
  const columns: PayrollColumns = {
    work: 0,
    allowance: 0,
    overtime: 0,
    bonus: 0,
    adjustment: 0,
    deduction: 0,
    insurance: 0,
    advance: 0,
    reimbursement: 0,
  }
  for (const line of lines) {
    const column = COLUMN_OF_KIND[line.kind]
    // Loại mới phải được xếp cột rõ ràng, nếu không tổng cột sẽ lệch số còn trả.
    if (!column) throw new Error(`Loại dòng lương chưa xếp cột: ${line.kind}`)
    columns[column] += line.amount
  }
  return columns
}
