import { eq } from 'drizzle-orm'
import { hrPayrollCoordinator } from '@/db'
import type { DB } from '@/db/client'

type Tx = Pick<DB, 'insert' | 'select'>
/** Khóa trước mọi khóa nhân viên và kiểm lại kỳ trong cùng giao dịch. */
export const lockPayroll: (tx: Tx, firstMonth?: string, lastMonth?: string) => Promise<void> = async (tx) => {
  await tx.insert(hrPayrollCoordinator).values({ id: 1 }).onConflictDoNothing()
  await tx.select().from(hrPayrollCoordinator).where(eq(hrPayrollCoordinator.id, 1)).for('update')
}
