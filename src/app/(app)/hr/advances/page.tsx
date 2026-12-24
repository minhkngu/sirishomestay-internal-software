import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { can, canView } from '@/domain/access'
import { payApprovedAdvanceAction } from '@/modules/approvals/actions'
import { listEmployeeOptions } from '@/modules/hr'
import { listAdjustments } from '@/modules/hr-payroll'
import { AdvanceList } from '@/modules/hr-payroll/ui'
import { getAccessContext, listFiles } from '@/modules/platform'

export default async function AdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string; focus?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const [employees, { advances }] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_payroll'),
    listAdjustments(db, ctx),
  ])
  const rows = await Promise.all(
    (collapsed ? [] : advances)
      .filter((advance) => advance.paidOn.startsWith(month))
      .reverse()
      .map(async ({ id, employeeId, paidOn, amount, method, status, reason, rejectReason }) => ({
        id,
        employeeId,
        paidOn,
        method,
        status,
        reason,
        rejectReason,
        amount: Number(amount),
        receipts: (await listFiles(db, ctx, 'advance_receipt', id)).map((file) => ({ id: file.id, name: file.name })),
      })),
  )
  return (
    <AdvanceList
      key={month}
      month={month}
      year={year}
      collapsed={collapsed}
      rows={rows}
      employees={employees}
      canEdit={can(ctx, 'hr_payroll')}
      focusId={params.focus}
      payAction={payApprovedAdvanceAction}
    />
  )
}
