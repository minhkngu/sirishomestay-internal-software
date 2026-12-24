import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { approvalViews, type ApprovalItem } from '@/domain/approvals'
import { todayVN } from '@/domain/dates'
import { NotFoundError } from '@/domain/errors'
import { listCorrectionApprovalFeed } from '@/modules/hr-attendance'
import { advanceEmployeeId, advanceLimit, listAdvanceApprovalFeed } from '@/modules/hr-payroll'
import { listApprovalFeed } from '@/modules/payments'

/** Gộp các đơn cần duyệt và lịch sử duyệt của mọi loại; mỗi loại tự lọc theo quyền người xem. */
export async function getApprovals(db: DB, ctx: AccessContext) {
  const [payments, corrections, advances] = await Promise.all([
    listApprovalFeed(db, ctx),
    listCorrectionApprovalFeed(db, ctx),
    listAdvanceApprovalFeed(db, ctx),
  ])
  const items: ApprovalItem[] = [...payments, ...corrections, ...advances]
  return approvalViews(items)
}
export type Approvals = Awaited<ReturnType<typeof getApprovals>>

/** Một khoản ứng cho popup trang Duyệt, lọc quyền như danh sách. */
export async function getAdvanceApproval(db: DB, ctx: AccessContext, id: string): Promise<ApprovalItem> {
  const item = (await listAdvanceApprovalFeed(db, ctx)).find((i) => i.id === id)
  if (!item) throw new NotFoundError()
  const employeeId = await advanceEmployeeId(db, id)
  return { ...item, advanceLimit: employeeId ? await advanceLimit(db, employeeId, todayVN()) : null }
}
