import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { can, canView } from '@/domain/access'
import { getPayrollMonth, listDisbursements, listRetainedTotals, toPayrollDisplay } from '@/modules/hr-payroll'
import { DisbursementList } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function PayrollPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const [payroll, records, held] = await Promise.all([
    getPayrollMonth(db, ctx, month),
    collapsed ? [] : listDisbursements(db, ctx, month),
    listRetainedTotals(db, ctx),
  ])
  const draft = 'status' in payroll ? payroll.snapshot : payroll
  return (
    <DisbursementList
      month={month}
      year={year}
      collapsed={collapsed}
      payroll={toPayrollDisplay(draft).payroll}
      records={records.map((record) => ({
        ...record,
        updatedAt: record.updatedAt.toISOString(),
        events: record.events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
      }))}
      held={held}
      canEdit={can(ctx, 'hr_payroll')}
    />
  )
}
