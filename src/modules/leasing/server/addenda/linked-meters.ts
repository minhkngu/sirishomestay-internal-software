import { and, eq } from 'drizzle-orm'
import { leaseFeeMeters, leaseFeeSnapshots } from '@/db'
import type { DB } from '@/db/client'

export async function linkedMeterIdsForLease(db: DB, leaseId: string): Promise<Set<string>> {
  const rows = await db
    .select({ meterId: leaseFeeMeters.meterId })
    .from(leaseFeeMeters)
    .innerJoin(leaseFeeSnapshots, eq(leaseFeeSnapshots.id, leaseFeeMeters.leaseFeeId))
    .where(and(eq(leaseFeeSnapshots.leaseId, leaseId), eq(leaseFeeSnapshots.quantitySource, 'meter')))
  return new Set(rows.map((x) => x.meterId))
}
