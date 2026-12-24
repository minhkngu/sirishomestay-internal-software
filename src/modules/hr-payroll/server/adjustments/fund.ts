import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'

/**
 * Sổ quỹ đã chi khoản ứng. Sổ nằm ở module cùng tầng nên không import được: tầng trên (approvals) đăng ký vào đây,
 * nhờ vậy sửa, đổi trạng thái và xoá khoản ứng giữ sổ khớp trong cùng transaction.
 */
export type AdvanceFund = {
  spentOn(tx: DB, advanceId: string): Promise<number>
  release(tx: DB, ctx: AccessContext, advanceId: string): Promise<void>
}

let fund: AdvanceFund | null = null

export function registerAdvanceFund(next: AdvanceFund) {
  fund = next
}

export function advanceFund(): AdvanceFund {
  if (!fund) throw new Error('Chưa đăng ký sổ quỹ chi ứng lương')
  return fund
}
