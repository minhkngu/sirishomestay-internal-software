import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { historyOf, waitingOf, type ApprovalItem } from '@/domain/approvals'
import { listCorrectionApprovalFeed } from '@/modules/hr-attendance'
import { listAdvanceApprovalFeed } from '@/modules/hr-payroll'
import { listApprovalFeed } from '@/modules/payments'

/** Gộp các đơn cần duyệt hoặc chi và lịch sử duyệt của mọi loại; mỗi loại tự lọc theo quyền người xem. */
export async function getApprovals(db: DB, ctx: AccessContext) {
  const [payments, corrections, advances] = await Promise.all([
    listApprovalFeed(db, ctx),
    listCorrectionApprovalFeed(db, ctx),
    listAdvanceApprovalFeed(db, ctx),
  ])
  const items: ApprovalItem[] = [...payments, ...corrections, ...advances]
  return { waiting: waitingOf(items), history: historyOf(items) }
}
export type Approvals = Awaited<ReturnType<typeof getApprovals>>
