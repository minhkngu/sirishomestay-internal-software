import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { can, canView } from '@/domain/access'
import { listEmployeeOptions } from '@/modules/hr'
import { listAttendanceMonth } from '@/modules/hr-attendance'
import { LeaveList } from '@/modules/hr-attendance/ui'
import { listAttendanceMonthShifts } from '@/modules/hr-schedule'
import { getPayrollMonth } from '@/modules/hr-payroll'
import { getAccessContext } from '@/modules/platform'

export default async function LeavesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_attendance')) notFound()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const canViewPayroll = canView(ctx, 'hr_payroll')
  const [employees, records, shifts, payroll] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_attendance'),
    collapsed ? [] : listAttendanceMonth(db, ctx, month),
    collapsed ? [] : listAttendanceMonthShifts(db, ctx, month),
    canViewPayroll && !collapsed ? getPayrollMonth(db, ctx, month) : null,
  ])
  const draft = payroll && ('status' in payroll ? payroll.snapshot : payroll)
  const penalties = Object.fromEntries(
    (draft?.employees ?? []).flatMap((employee) =>
      employee.lines
        .filter((line) => line.kind === 'no_notice_penalty' && line.sourceId)
        .map((line) => [line.sourceId!, Math.abs(line.amount)]),
    ),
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
      employees={employees}
      shifts={shifts}
      penalties={penalties}
      canViewPayroll={canViewPayroll}
      canEdit={can(ctx, 'hr_attendance')}
    />
  )
}
