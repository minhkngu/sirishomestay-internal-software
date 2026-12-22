import { desc, inArray, ne } from 'drizzle-orm'
import { hrEmployees, hrSalaryAdvances, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, canView, type AccessContext } from '@/domain/access'
import type { ApprovalItem } from '@/domain/approvals'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'
import { canDecideAdvance } from '../../domain/advance-approvers'
import { advanceStatusLabel } from '../../domain/advance-status'
import { loadAdvanceApproverIds } from './requests'

const LIMIT = 300

/** "2026-12" thành "12/2026". */
const monthText = (month: string) => month.split('-').reverse().join('/')

/**
 * Khoản ứng lương và yêu cầu ứng cho trang Duyệt. Người xem thấy yêu cầu của chính mình; người duyệt và người có
 * quyền xem Bảng lương thấy mọi khoản (trừ yêu cầu đã rút). Chờ duyệt và chờ chi nằm ở Cần xử lý, còn lại vào Lịch sử.
 */
export async function listAdvanceApprovalFeed(db: DB, ctx: AccessContext): Promise<ApprovalItem[]> {
  const approverIds = await loadAdvanceApproverIds(db)
  const seesAll = canView(ctx, 'hr_payroll')
  const found = await db
    .select()
    .from(hrSalaryAdvances)
    .where(ne(hrSalaryAdvances.status, 'cancelled'))
    .orderBy(desc(hrSalaryAdvances.createdAt))
    .limit(LIMIT)
  // Người duyệt (không xem Bảng lương) thấy yêu cầu đang chờ duyệt và những yêu cầu chính họ đã xử lý xong;
  // khoản nhân sự ghi trực tiếp và khoản đang chờ chi không thuộc việc của họ.
  const rows = found.filter(
    (r) =>
      seesAll ||
      r.createdBy === ctx.userId ||
      (canDecideAdvance(ctx, r, approverIds) &&
        (r.status === 'requested' || (r.status !== 'pending' && r.decidedBy === ctx.userId))),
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
  const canPay = can(ctx, 'hr_payroll')
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? ''
  return rows.map((r): ApprovalItem => {
    const requested = r.status === 'requested'
    const waiting = requested || r.status === 'pending'
    const rejected = r.status === 'rejected'
    const href = seesAll
      ? `/hr/advances?month=${r.paidOn.slice(0, 7)}&focus=${r.id}`
      : r.createdBy === ctx.userId
        ? '/my-advances'
        : '/approvals'
    return {
      key: `advance:${r.id}`,
      kind: 'advance',
      id: r.id,
      href,
      code: '',
      title: `Ứng lương · ${employees.find((e) => e.id === r.employeeId)?.name ?? ''}`,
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
      state: waiting ? 'waiting' : rejected ? 'rejected' : 'done',
      stateLabel: advanceStatusLabel(r.status),
      action: requested ? (canDecideAdvance(ctx, r, approverIds) ? 'approve' : null) : waiting && canPay ? 'pay' : null,
      decidedByName: nameOf(r.decidedBy),
      // Khoản có trước khi thêm cột trạng thái không có giờ bấm chi: lấy ngày chi lúc 00:00 giờ Việt Nam.
      decidedAt: waiting
        ? null
        : rejected
          ? (r.decidedAt ?? r.createdAt).toISOString()
          : (r.disbursedAt ?? new Date(`${r.paidOn}T00:00:00+07:00`)).toISOString(),
      reason: rejected ? r.rejectReason : '',
      revision: null,
    }
  })
}
