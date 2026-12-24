import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'

/** Module khác cho phép xem (chỉ đọc) một sự cố mà người xem không có tên, vd. sự cố đã nằm trong phiếu chi. */
export type IncidentViewGrant = (db: Pick<DB, 'select'>, ctx: AccessContext, incidentId: string) => Promise<boolean>

const grants = new Set<IncidentViewGrant>()

export function registerIncidentViewGrant(grant: IncidentViewGrant) {
  grants.add(grant)
}

export async function hasIncidentViewGrant(db: Pick<DB, 'select'>, ctx: AccessContext, incidentId: string) {
  for (const grant of grants) if (await grant(db, ctx, incidentId)) return true
  return false
}
