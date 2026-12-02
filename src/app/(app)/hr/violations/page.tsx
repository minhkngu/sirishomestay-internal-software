import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import { listAdjustments, toEditableAdjustment } from '@/modules/hr-payroll'
import { ViolationList } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function ViolationsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const [employees, { rules, adjustments }] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_payroll'),
    listAdjustments(db, ctx),
  ])
  const rows = adjustments
    .filter((item) => item.kind === 'violation' && item.day.startsWith(month))
    .map((item) => {
      const row = toEditableAdjustment(item)
      return {
        ...row,
        description: item.description,
        byRule: row.unit !== null,
        unit: row.unit ?? null,
        quantity: row.quantity ?? 1,
        ruleId: row.ruleId ?? null,
      }
    })
    .reverse()
  return (
    <ViolationList
      key={month}
      month={month}
      rows={rows}
      employees={employees}
      rules={rules}
      canEdit={can(ctx, 'hr_payroll')}
    />
  )
}
