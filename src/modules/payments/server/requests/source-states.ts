import { inArray } from 'drizzle-orm'
import { incidents, maintenanceLogs, purchases, shortTermCashTransactions } from '@/db'
import type { DB } from '@/db/client'
import { canView, type AccessContext, type UsePermission } from '@/domain/access'
import type { LineType, RequestLine, SourceState } from '../../domain/payment-request'

const SOURCES: Partial<
  Record<
    LineType,
    {
      table: typeof incidents | typeof maintenanceLogs | typeof purchases | typeof shortTermCashTransactions
      permission: UsePermission
    }
  >
> = {
  incident: { table: incidents, permission: 'incidents' },
  maintenance: { table: maintenanceLogs, permission: 'maintenance' },
  purchase: { table: purchases, permission: 'purchasing' },
  advance: { table: shortTermCashTransactions, permission: 'short_term_cash' },
}

/** Trạng thái nguồn của từng dòng, cùng thứ tự với `lines`; `null` là khoản nhập tay. */
export async function getSourceStates(
  db: DB,
  ctx: AccessContext,
  lines: RequestLine[],
): Promise<(SourceState | null)[]> {
  const found = new Set<string>()
  for (const [type, source] of Object.entries(SOURCES)) {
    const ids = lines.flatMap((l) => (l.type === type && l.sourceId ? [l.sourceId] : []))
    if (!ids.length) continue
    const rows = await db.select({ id: source.table.id }).from(source.table).where(inArray(source.table.id, ids))
    for (const row of rows) found.add(row.id)
  }
  return lines.map((line) => {
    const source = SOURCES[line.type]
    if (!source || !line.sourceId) return null
    if (!found.has(line.sourceId)) return 'missing'
    return canView(ctx, source.permission) ? 'ok' : 'no_access'
  })
}
