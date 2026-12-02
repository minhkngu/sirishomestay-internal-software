/** Khoản đã ghi, đủ dữ liệu để điền lại biểu mẫu sửa. */
export type EditableAdjustment = {
  id: string
  employeeId: string
  /** Loại khoản, để popup sửa mở đúng biểu mẫu. */
  kind?: string
  day: string
  amount: number
  /** Ghi chú vi phạm, lý do điều chỉnh hoặc thưởng. */
  note: string
  method?: string
  ruleId?: string | null
  /** Mức một đơn vị đã lưu; null khi nhập tiền theo thực tế. */
  unit?: number | null
  quantity?: number
}

export function toEditableAdjustment(row: {
  id: string
  employeeId: string
  day: string
  kind: string
  amount: string
  description: string
  note: string
  ruleId: string | null
  ruleAmountSnapshot: string | null
}): EditableAdjustment {
  const unit = row.ruleAmountSnapshot === null ? null : Number(row.ruleAmountSnapshot)
  const amount = Number(row.amount)
  return {
    id: row.id,
    employeeId: row.employeeId,
    kind: row.kind,
    day: row.day,
    amount,
    note: row.kind === 'violation' ? row.note : row.description,
    ruleId: row.ruleId,
    unit,
    // Tiền trừ theo mức luôn là mức × số lượng, nên suy ngược được số lượng.
    quantity: unit ? Math.round(amount / unit) : 1,
  }
}
