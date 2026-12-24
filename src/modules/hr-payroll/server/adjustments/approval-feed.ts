import { desc, eq, inArray, ne } from 'drizzle-orm'
import { hrEmployees, hrSalaryAdvances, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, canView, type AccessContext } from '@/domain/access'
import { ownRequestReason, type ApprovalItem } from '@/domain/approvals'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import { canDecideAdvance } from '../../domain/advance-approvers'
import { advanceStatusLabel } from '../../domain/advance-status'
import { canPayAdvance } from './service'

const LIMIT = 300

/** "2026-12" thành "12/2026". */
const monthText = (month: string) => month.split('-').reverse().join('/')

/**
 * Khoản ứng lương và yêu cầu ứng cho trang Duyệt. Người xem thấy yêu cầu của chính mình; người duyệt và người có
 * quyền xem Bảng lương thấy mọi khoản (trừ yêu cầu đã rút). Chỉ yêu cầu chờ duyệt còn đang chờ; đã duyệt hay từ chối đều vào Lịch sử.
 */
export async function listAdvanceApprovalFeed(db: DB, ctx: AccessContext): Promise<ApprovalItem[]> {
  const seesAll = canView(ctx, 'hr_payroll')
  const canPay = canPayAdvance(ctx)
  const found = await db
    .select()
    .from(hrSalaryAdvances)
    .where(ne(hrSalaryAdvances.status, 'cancelled'))
    .orderBy(desc(hrSalaryAdvances.createdAt))
    .limit(LIMIT)
  // Người chi thấy khoản đã duyệt trong Lịch sử (Quỹ kế toán dẫn liên kết sang đây). Người duyệt (không xem Bảng
  // lương) thấy yêu cầu đang chờ duyệt và những yêu cầu chính họ đã quyết định.
  const rows = found.filter(
    (r) =>
      // Khoản nhân sự ghi trực tiếp không qua bước duyệt nên không thuộc trang này.
      (r.status === 'requested' || r.status === 'rejected' || r.decidedBy !== null) &&
      (seesAll ||
        r.createdBy === ctx.userId ||
        (canPay && (r.status === 'pending' || r.status === 'paid')) ||
        (canDecideAdvance(ctx, r) && (r.status === 'requested' || r.decidedBy === ctx.userId))),
  )
  if (!rows.length) return []
  const [employees, people] = await Promise.all([
    db
      .select({ id: hrEmployees.id, name: hrEmployees.fullName })
      .from(hrEmployees)
      .where(
        inArray(
          hrEmployees.id,
          rows.map((r) => r.employeeId),
        ),
      ),
    db
      .select({ id: userProfiles.id, name: userProfiles.fullName })
      .from(userProfiles)
      .where(
        inArray(userProfiles.id, [
          ...new Set(rows.flatMap((r) => [r.createdBy, ...(r.decidedBy ? [r.decidedBy] : [])])),
        ]),
      ),
  ])
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? ''
  return rows.map((r): ApprovalItem => {
    const requested = r.status === 'requested'
    const rejected = r.status === 'rejected'
    const mine = r.createdBy === ctx.userId
    return {
      key: `advance:${r.id}`,
      kind: 'advance',
      id: r.id,
      href: `/approvals/advances/${r.id}`,
      mine,
      canWithdraw: requested && mine,
      note: r.reason,
      recordHref:
        seesAll && r.status === 'paid' ? `/hr/advances?month=${r.paidOn.slice(0, 7)}&focus=${r.id}` : undefined,
      code: '',
      title: employees.find((e) => e.id === r.employeeId)?.name ?? '',
      places: '',
      detail: [
        PAYMENT_METHOD_DISPLAY_LABELS[r.method] ?? r.method,
        `trừ từ tháng ${monthText(r.startMonth)}`,
        requested ? r.reason : '',
      ]
        .filter(Boolean)
        .join(' · '),
      amount: Number(r.amount),
      requesterName: nameOf(r.createdBy),
      createdAt: r.createdAt.toISOString(),
      state: requested ? 'waiting' : rejected ? 'rejected' : 'done',
      stateLabel: requested || rejected ? advanceStatusLabel(r.status) : 'Đã duyệt',
      action: requested && canDecideAdvance(ctx, r) ? 'approve' : null,
      blockedReason: requested ? ownRequestReason(ctx, r.createdBy, can(ctx, 'hr_advance_approve')) : undefined,
      decidedByName: nameOf(r.decidedBy),
      decidedAt: requested ? null : (r.decidedAt ?? r.createdAt).toISOString(),
      reason: rejected ? r.rejectReason : '',
      revision: null,
    }
  })
}

/** Nhân viên của một khoản ứng; người gọi đã lọc quyền xem khoản đó. */
export async function advanceEmployeeId(db: DB, id: string): Promise<string | null> {
  const [row] = await db
    .select({ employeeId: hrSalaryAdvances.employeeId })
    .from(hrSalaryAdvances)
    .where(eq(hrSalaryAdvances.id, id))
  return row?.employeeId ?? null
}
