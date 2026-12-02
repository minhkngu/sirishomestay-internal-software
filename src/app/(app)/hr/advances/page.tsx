import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import { listAdjustments } from '@/modules/hr-payroll'
import { AdvanceList } from '@/modules/hr-payroll/ui'
import { getAccessContext, listFiles } from '@/modules/platform'

export default async function AdvancesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const [employees, { advances }] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_payroll'),
    listAdjustments(db, ctx),
  ])
  const rows = await Promise.all(
    advances
      .filter((advance) => advance.paidOn.startsWith(month))
      .reverse()
      .map(async ({ id, employeeId, paidOn, amount, method }) => ({
        id,
        employeeId,
        paidOn,
        method,
        amount: Number(amount),
        receipts: (await listFiles(db, ctx, 'advance_receipt', id)).map((file) => ({ id: file.id, name: file.name })),
      })),
  )
  return <AdvanceList key={month} month={month} rows={rows} employees={employees} canEdit={can(ctx, 'hr_payroll')} />
}
