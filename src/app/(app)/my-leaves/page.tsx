import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { PageHeader } from '@/components/list/page-header'
import { getMyEmployee } from '@/modules/hr'
import { listMyAttendanceRecords } from '@/modules/hr-attendance'
import { LeaveList } from '@/modules/hr-attendance/ui'
import { getMyPayroll } from '@/modules/hr-payroll'
import { getAccessContext } from '@/modules/platform'

export default async function MyLeavesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const employee = await getMyEmployee(db, ctx)
  if (!employee)
    return (
      <div className="space-y-4">
        <PageHeader title="Ngày nghỉ" />
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      </div>
    )
  const [records, payroll] = collapsed
    ? [[], null]
    : await Promise.all([listMyAttendanceRecords(db, ctx, month), getMyPayroll(db, ctx, month)])
  // Mức phạt nghỉ không báo trước của chính người này, lấy từ phiếu lương.
  const penalties = Object.fromEntries(
    (payroll?.employee.lines ?? [])
      .filter((line) => line.kind === 'no_notice_penalty' && line.sourceId)
      .map((line) => [line.sourceId!, Math.abs(line.amount)]),
  )
  return (
    <LeaveList
      key={month}
      month={month}
      year={year}
      collapsed={collapsed}
      records={records.filter(
        (item) => (item.kind === 'unpaid_leave' || item.kind === 'paid_leave') && item.day.startsWith(month),
      )}
      employees={[employee]}
      shifts={[]}
      penalties={penalties}
      canViewPayroll
      canEdit={false}
      basePath="/my-leaves"
    />
  )
}
