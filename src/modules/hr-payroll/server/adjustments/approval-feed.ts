import { desc, inArray } from 'drizzle-orm'
import { hrEmployees, hrSalaryAdvances, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, canView, type AccessContext } from '@/domain/access'
import type { ApprovalItem } from '@/domain/approvals'
import { PAYMENT_METHOD_DISPLAY_LABELS } from '@/domain/payment-labels'

const LIMIT = 300

/** "2026-12" thành "12/2026". */
const monthText = (month: string) => month.split('-').reverse().join('/')

/** Khoản ứng lương cho trang Duyệt: chờ chi thì nằm ở Cần xử lý, đã chi thì vào Lịch sử. Cần quyền xem Bảng lương. */
export async function listAdvanceApprovalFeed(db: DB, ctx: AccessContext): Promise<ApprovalItem[]> {
  if (!canView(ctx, 'hr_payroll')) return []
  const rows = await db.select().from(hrSalaryAdvances).orderBy(desc(hrSalaryAdvances.createdAt)).limit(LIMIT)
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
        inArray(
          userProfiles.id,
          rows.map((r) => r.createdBy),
        ),
      ),
  ])
  const canPay = can(ctx, 'hr_payroll')
  return rows.map((r): ApprovalItem => {
    const waiting = r.status === 'pending'
    return {
      key: `advance:${r.id}`,
      kind: 'advance',
      id: r.id,
      href: `/hr/advances?month=${r.paidOn.slice(0, 7)}&focus=${r.id}`,
      title: `Ứng lương · ${employees.find((e) => e.id === r.employeeId)?.name ?? ''}`,
      detail: [PAYMENT_METHOD_DISPLAY_LABELS[r.method] ?? r.method, `trừ từ tháng ${monthText(r.startMonth)}`].join(
        ' · ',
      ),
      amount: Number(r.amount),
      requesterName: people.find((p) => p.id === r.createdBy)?.name ?? '',
      createdAt: r.createdAt.toISOString(),
      state: waiting ? 'waiting' : 'done',
      stateLabel: waiting ? 'Chờ chi' : 'Đã chi',
      action: waiting && canPay ? 'pay' : null,
      decidedByName: '',
      // Khoản có trước khi thêm cột trạng thái không có giờ bấm chi: lấy ngày chi lúc 00:00 giờ Việt Nam.
      decidedAt: waiting ? null : (r.disbursedAt ?? new Date(`${r.paidOn}T00:00:00+07:00`)).toISOString(),
      reason: '',
    }
  })
}
