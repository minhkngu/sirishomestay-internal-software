import { z } from 'zod'

/** Loại dòng trong sổ tiền mặt của tài chính: nạp, rút (nhập tay), chi phiếu thanh toán và chi ứng lương (tự ghi). */
export const FINANCE_CASH_KINDS = ['topup', 'withdraw', 'payment', 'advance'] as const
export type FinanceCashKind = (typeof FINANCE_CASH_KINDS)[number]

export const FINANCE_CASH_KIND_LABELS: Record<FinanceCashKind, string> = {
  topup: 'Nạp tiền vào',
  withdraw: 'Rút ra',
  payment: 'Chi thanh toán',
  advance: 'Chi ứng lương',
}

/** Dòng nhập tay: chỉ nạp hoặc rút; chi phiếu thanh toán do việc chi phiếu tự ghi. */
export const financeCashEntryInput = z.object({
  kind: z.enum(['topup', 'withdraw']),
  amount: z.number().int().positive().safe(),
  occurredOn: z.iso.date(),
  note: z.string().trim().max(500).default(''),
})
export type FinanceCashEntryInput = z.input<typeof financeCashEntryInput>

/** Nạp cộng vào số dư; rút và chi trừ ra. */
export const signedFinanceCash = (kind: FinanceCashKind, amount: number) => (kind === 'topup' ? amount : -amount)

export const financeCashBalance = (entries: { kind: FinanceCashKind; amount: number }[]) =>
  entries.reduce((sum, e) => sum + signedFinanceCash(e.kind, e.amount), 0)

/** Ghi chú đứng đầu dòng chi khi phiếu đã bị xoá mà tiền không hoàn về sổ. */
export const FINANCE_CASH_ORPHAN_NOTE = 'Phiếu đã xoá, tiền không hoàn về'
