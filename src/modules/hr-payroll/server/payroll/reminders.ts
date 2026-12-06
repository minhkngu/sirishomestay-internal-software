import { and, eq } from 'drizzle-orm'
import { hrPayrollVersions } from '@/db'
import { can } from '@/domain/access'
import { registerReminderProvider } from '@/modules/platform'

/** Từ ngày này của tháng, tháng trước mà chưa chốt lương thì nhắc. */
const FINALIZE_FROM_DAY = 5

/** Chưa chốt lương tháng trước (chưa chốt lần nào, hoặc đã mở lại mà chưa chốt lại). */
registerReminderProvider('hr-payroll', async (db, ctx, today) => {
  if (!can(ctx, 'hr_payroll') || Number(today.slice(8)) < FINALIZE_FROM_DAY) return []
  const year = Number(today.slice(0, 4))
  const monthNo = Number(today.slice(5, 7))
  const prev = monthNo === 1 ? `${year - 1}-12` : `${year}-${String(monthNo - 1).padStart(2, '0')}`
  const [finalized] = await db
    .select({ id: hrPayrollVersions.id })
    .from(hrPayrollVersions)
    .where(and(eq(hrPayrollVersions.month, prev), eq(hrPayrollVersions.status, 'finalized')))
    .limit(1)
  if (finalized) return []
  const [mm, yyyy] = [prev.slice(5), prev.slice(0, 4)]
  return [
    {
      kind: 'payroll_not_finalized',
      title: 'Chưa chốt lương',
      href: `/hr/payroll?month=${prev}`,
      items: [
        {
          label: `Bảng lương tháng ${mm}/${yyyy}`,
          sub: 'Kiểm tra chấm công, ứng lương, vi phạm rồi chốt lương',
          href: `/hr/payroll?month=${prev}`,
          severity: 'warning' as const,
          roomId: null,
        },
      ],
    },
  ]
})
