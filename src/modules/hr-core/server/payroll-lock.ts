import { and, eq, gte, lte } from 'drizzle-orm'
import { hrPayrollCoordinator, hrPayrollVersions } from '@/db'
import type { DB } from '@/db/client'
import { ValidationError } from '@/domain/errors'

type Tx = Pick<DB, 'insert' | 'select'>
/** Khóa trước mọi khóa nhân viên và kiểm lại kỳ trong cùng giao dịch. */
export async function lockPayroll(tx: Tx, firstMonth?: string, lastMonth?: string): Promise<void> {
  await tx.insert(hrPayrollCoordinator).values({ id: 1 }).onConflictDoNothing()
  await tx.select().from(hrPayrollCoordinator).where(eq(hrPayrollCoordinator.id, 1)).for('update')
  if (!firstMonth) return
  const [closed] = await tx
    .select({ id: hrPayrollVersions.id })
    .from(hrPayrollVersions)
    .where(
      and(
        eq(hrPayrollVersions.status, 'finalized'),
        gte(hrPayrollVersions.month, firstMonth),
        lastMonth ? lte(hrPayrollVersions.month, lastMonth) : undefined,
      ),
    )
    .limit(1)
  if (closed) throw new ValidationError('Kỳ lương đã chốt; hãy mở lại kỳ trước khi sửa dữ liệu')
}
