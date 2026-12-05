import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { getPayrollMonth, listDisbursements, toPayrollDisplay } from '@/modules/hr-payroll'
import { DisbursementList } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function PayrollPaymentsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const [payroll, records] = await Promise.all([getPayrollMonth(db, ctx, month), listDisbursements(db, ctx, month)])
  const draft = 'status' in payroll ? payroll.snapshot : payroll
  return (
    <DisbursementList
      month={month}
      payroll={toPayrollDisplay(draft).payroll}
      records={records.map((record) => ({
        ...record,
        updatedAt: record.updatedAt.toISOString(),
        events: record.events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
      }))}
      canEdit={can(ctx, 'hr_payroll')}
    />
  )
}
