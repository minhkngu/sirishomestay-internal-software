import { inArray, sql } from 'drizzle-orm'
import { invoiceLines, payments } from '@/db'
import type { DB } from '@/db/client'

/** Tổng tiền và đã thu của các ID mà nơi gọi đã lọc quyền và cơ sở. */
export async function readInvoiceAmounts(
  db: Pick<DB, 'select'>,
  invoiceIds: readonly string[],
): Promise<Map<string, { total: number; paid: number }>> {
  const ids = [...new Set(invoiceIds)]
  const result = new Map(ids.map((id) => [id, { total: 0, paid: 0 }]))
  if (!ids.length) return result
  const [totals, paid] = await Promise.all([
    db
      .select({ id: invoiceLines.invoiceId, amount: sql<number>`sum(${invoiceLines.amount})::float8` })
      .from(invoiceLines)
      .where(inArray(invoiceLines.invoiceId, ids))
      .groupBy(invoiceLines.invoiceId),
    db
      .select({ id: payments.invoiceId, amount: sql<number>`sum(${payments.amount})::float8` })
      .from(payments)
      .where(inArray(payments.invoiceId, ids))
      .groupBy(payments.invoiceId),
  ])
  for (const row of totals) result.get(row.id)!.total = row.amount
  for (const row of paid) result.get(row.id)!.paid = row.amount
  return result
}
