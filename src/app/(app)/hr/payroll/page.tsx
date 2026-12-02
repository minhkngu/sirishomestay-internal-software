import { notFound } from 'next/navigation'
import Link from 'next/link'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { addMonths, todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import { listAttendanceForPayroll } from '@/modules/hr-attendance'
import { getPayrollMonth, listAdjustments, listPayrollVersions, toPayrollDisplay } from '@/modules/hr-payroll'
import { MonthlyPayroll } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const [payroll, employees, { rules }, versions, attendance] = await Promise.all([
    getPayrollMonth(db, ctx, month),
    listEmployeeOptions(db, ctx, 'hr_payroll'),
    listAdjustments(db, ctx),
    listPayrollVersions(db, ctx, month),
    listAttendanceForPayroll(db, ctx, month),
  ])
  const display = toPayrollDisplay('status' in payroll ? payroll.snapshot : payroll)
  const safePayroll = 'status' in payroll ? { ...payroll, snapshot: display.payroll } : display.payroll
  const safeVersions = versions.map(({ id, version, status, reopenReason, snapshot }) => ({
    id,
    version,
    status,
    reopenReason,
    snapshot: toPayrollDisplay(snapshot as import('@/modules/hr-payroll').PayrollDraft).payroll,
  }))
  return (
    <div className="space-y-4">
      <PageHeader title="Bảng lương" />
      <div className="flex gap-4">
        <Link href={`?month=${addMonths(`${month}-01`, -1).slice(0, 7)}`}>Tháng trước</Link>
        <strong>{month}</strong>
        <Link href={`?month=${addMonths(`${month}-01`, 1).slice(0, 7)}`}>Tháng sau</Link>
      </div>
      <MonthlyPayroll
        key={month}
        month={month}
        payroll={safePayroll}
        advances={display.advances}
        violations={display.violations}
        employees={employees}
        rules={rules}
        attendance={attendance}
        versions={safeVersions}
        canEdit={can(ctx, 'hr_payroll')}
        canViewEmployees={canView(ctx, 'hr')}
        canViewAttendance={canView(ctx, 'hr_attendance')}
      />
    </div>
  )
}
