import { and, desc, eq, inArray, ne } from 'drizzle-orm'
import { hrAttendanceRequests, hrEmployees, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, type AccessContext } from '@/domain/access'
import { ownRequestReason, type ApprovalItem } from '@/domain/approvals'
import { formatDateVN } from '@/domain/dates'
import { canDecideCorrection } from '../../domain/correction'

const LIMIT = 300
const KIND_TEXT = { wrong: 'Sai giờ hoặc sai ngày', missing: 'Thiếu chấm công' } as const

/** Yêu cầu sửa chấm công cho trang Duyệt: người có quyền Chấm công thấy hết, người khác chỉ thấy yêu cầu mình đã gửi. */
export async function listCorrectionApprovalFeed(db: DB, ctx: AccessContext): Promise<ApprovalItem[]> {
  const all = can(ctx, 'hr_attendance')
  const rows = await db
    .select()
    .from(hrAttendanceRequests)
    .where(
      and(ne(hrAttendanceRequests.status, 'draft'), all ? undefined : eq(hrAttendanceRequests.createdBy, ctx.userId)),
    )
    .orderBy(desc(hrAttendanceRequests.createdAt))
    .limit(LIMIT)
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
  const employeeName = (id: string) => employees.find((e) => e.id === id)?.name ?? ''
  const personName = (id: string | null) => people.find((p) => p.id === id)?.name ?? ''

  return rows.map((r): ApprovalItem => {
    const base = {
      key: `attendance:${r.id}`,
      kind: 'attendance' as const,
      id: r.id,
      href: `/hr/corrections/${r.id}`,
      code: '',
      title: `${employeeName(r.employeeId)}, ngày ${formatDateVN(r.day)}`,
      places: '',
      detail: [KIND_TEXT[r.kind], r.reason].filter(Boolean).join(' · '),
      amount: null,
      requesterName: personName(r.createdBy),
      createdAt: r.createdAt.toISOString(),
      revision: null,
      mine: r.createdBy === ctx.userId,
      canWithdraw: r.status === 'pending' && r.createdBy === ctx.userId,
    }
    if (r.status === 'pending')
      return {
        ...base,
        state: 'waiting',
        stateLabel: 'Chờ duyệt',
        action: canDecideCorrection(ctx, r) ? 'approve' : null,
        blockedReason: ownRequestReason(ctx, r.createdBy, can(ctx, 'hr_attendance_approve')),
        decidedByName: '',
        decidedAt: null,
        reason: '',
      }
    const approved = r.status === 'approved'
    return {
      ...base,
      state: approved ? 'done' : 'rejected',
      stateLabel: approved ? 'Đã duyệt' : 'Từ chối',
      action: null,
      decidedByName: personName(r.decidedBy),
      decidedAt: r.decidedAt?.toISOString() ?? r.updatedAt.toISOString(),
      reason: approved ? '' : r.rejectReason,
    }
  })
}
