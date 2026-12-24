/** Nguồn tiền khi chi khoản ứng lương: dùng chung cho trang Duyệt và trang Ứng lương. */
export const ADVANCE_PAY_SOURCES = ['transfer', 'finance_cash', 'direct_cash'] as const
export type AdvancePaySource = (typeof ADVANCE_PAY_SOURCES)[number]

export const ADVANCE_PAY_SOURCE_LABELS: Record<AdvancePaySource, string> = {
  transfer: 'Chuyển khoản',
  finance_cash: 'Tiền mặt — trừ Quỹ kế toán',
  direct_cash: 'Tiền mặt ngoài Quỹ kế toán',
}

/** Gợi ý theo hình thức ghi trên khoản ứng. */
export const defaultPaySource = (method: string): AdvancePaySource =>
  method === 'transfer' ? 'transfer' : 'finance_cash'
