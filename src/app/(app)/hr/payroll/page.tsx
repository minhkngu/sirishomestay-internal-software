import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import {
  getPayrollMonth,
  listAdjustments,
  listPayrollVersions,
  toEditableAdjustment,
  toPayrollDisplay,
} from '@/modules/hr-payroll'
import { PageHeader } from '@/components/list/page-header'
import { YearMonthAccordion } from '@/components/list/year-month-accordion'
import { MonthlyPayroll } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const validMonth = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : null
  // Có `?year=` mà không có tháng: người dùng đã thu gọn hết, chỉ giữ bộ lọc năm.
  const yearOnly = !validMonth && params.year && /^\d{4}$/.test(params.year) ? Number(params.year) : null
  if (yearOnly)
    return (
      <div className="space-y-4">
        <PageHeader title="Bảng lương" />
        <YearMonthAccordion basePath="/hr/payroll" month={null} year={yearOnly}>
          {null}
        </YearMonthAccordion>
      </div>
    )
  const month = validMonth ?? todayVN().slice(0, 7)
  const [payroll, employees, { rules, adjustments }, versions] = await Promise.all([
    getPayrollMonth(db, ctx, month),
    listEmployeeOptions(db, ctx, 'hr_payroll'),
    listAdjustments(db, ctx),
    listPayrollVersions(db, ctx, month),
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
  const content = (
    <MonthlyPayroll
      key={month}
      month={month}
      payroll={safePayroll}
      advances={display.advances}
      violations={display.violations}
      employees={employees}
      rules={rules}
      adjustments={adjustments.filter((item) => item.day.startsWith(month)).map(toEditableAdjustment)}
      versions={safeVersions}
      canEdit={can(ctx, 'hr_payroll')}
      canViewEmployees={canView(ctx, 'hr')}
      canViewAttendance={canView(ctx, 'hr_attendance')}
    />
  )
  return (
    <div className="space-y-4">
      <PageHeader title="Bảng lương" />
      <YearMonthAccordion basePath="/hr/payroll" month={month}>
        {content}
      </YearMonthAccordion>
    </div>
  )
}
