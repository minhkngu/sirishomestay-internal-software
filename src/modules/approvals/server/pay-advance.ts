import { z } from 'zod'
import type { DB } from '@/db/client'
import { ADVANCE_PAY_SOURCES } from '@/domain/advance-payout'
import type { AccessContext } from '@/domain/access'
import { parseInput } from '@/lib/zod-errors'
import { spendFinanceCashForAdvance } from '@/modules/cashbook'
import { disburseApprovedAdvance } from '@/modules/hr-payroll'

const payAdvanceInput = z.object({
  id: z.uuid(),
  source: z.enum(ADVANCE_PAY_SOURCES),
  paidOn: z.iso.date(),
})

/** Chi khoản ứng đang chờ chi; tiền lấy từ Quỹ kế toán thì trừ sổ trong cùng transaction. */
export async function payApprovedAdvance(db: DB, ctx: AccessContext, input: unknown) {
  const data = parseInput(payAdvanceInput, input)
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const { advance, employeeName } = await disburseApprovedAdvance(tx, ctx, {
      id: data.id,
      method: data.source === 'transfer' ? 'transfer' : 'cash',
      paidOn: data.paidOn,
    })
    if (data.source === 'finance_cash')
      await spendFinanceCashForAdvance(tx, ctx, {
        advanceId: advance.id,
        amount: Number(advance.amount),
        occurredOn: data.paidOn,
        note: `Ứng lương · ${employeeName}`,
      })
    return { advance, employeeName }
  })
}
