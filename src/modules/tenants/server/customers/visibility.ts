import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm'
import { facilities, tenants } from '@/db'
import type { DB } from '@/db/client'
import { can, facilityScope, seesAllFacilities, type AccessContext } from '@/domain/access'

/**
 * Hồ sơ hiện với người xem nếu cơ sở nhà hoặc một lần tham gia (cọc, hợp đồng, lượt ở) nằm trong phạm vi của họ.
 * Toà đã đóng không tính vào phạm vi của người chỉ xem một số cơ sở (D6). `scopeOverride` dùng cho chuyển dữ liệu:
 * xét theo cơ sở của dòng nguồn, kể cả khi tài khoản chạy xem được tất cả.
 * Trả `undefined` khi xem được tất cả, `false` khi không có cơ sở nào.
 */
export async function visibleCondition(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  scopeOverride?: string[],
): Promise<SQL | undefined | false> {
  const base = scopeOverride ?? facilityScope(ctx)
  if (base === 'all') return undefined
  // Chuyển dữ liệu xét đúng cơ sở của dòng nguồn (kể cả toà đã đóng); người dùng thường chỉ tính toà đang hoạt động.
  const active =
    scopeOverride || base.length === 0
      ? base
      : (
          await db
            .select({ id: facilities.id })
            .from(facilities)
            .where(and(inArray(facilities.id, base), eq(facilities.isActive, true)))
        ).map((f) => f.id)
  if (active.length === 0) return false
  const ids = sql.join(
    active.map((id) => sql`${id}`),
    sql`, `,
  )
  return or(
    inArray(tenants.homeFacilityId, active),
    sql`exists (select 1 from short_term_guests g join short_term_stays s on s.id = g.stay_id where g.tenant_id = ${tenants.id} and s.facility_id in (${ids}))`,
    sql`exists (select 1 from leases l join rooms r on r.id = l.room_id where l.tenant_id = ${tenants.id} and r.facility_id in (${ids}))`,
    sql`exists (select 1 from deposit_contracts d join rooms r on r.id = d.room_id where d.tenant_id = ${tenants.id} and r.facility_id in (${ids}))`,
    sql`exists (select 1 from lease_occupants o join leases l on l.id = o.lease_id join rooms r on r.id = l.room_id where o.tenant_id = ${tenants.id} and r.facility_id in (${ids}))`,
  )!
}

/** Khách người dùng được đưa vào chứng từ: cơ sở nhà hoặc một lần tham gia nằm trong phạm vi của họ. */
export async function isTenantVisible(db: Pick<DB, 'select'>, ctx: AccessContext, tenantId: string): Promise<boolean> {
  const visible = await visibleCondition(db, ctx)
  if (visible === false) return false
  const [row] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), visible))
  return !!row
}

/**
 * Cơ sở nhà mặc định cho hồ sơ người dùng tạo: cơ sở ưu tiên nếu họ được ghi ở đó, nếu không thì cơ sở đầu tiên
 * (theo mã) họ được ghi, để hồ sơ vừa tạo không rơi khỏi phạm vi của chính họ. Người xem tất cả cơ sở giữ nguyên.
 * Trả `null` khi người dùng không có cơ sở nào được ghi.
 */
export function defaultHomeFacility(ctx: AccessContext, preferred: string | null): string | null {
  if (preferred && can(ctx, 'tenants', preferred)) return preferred
  if (ctx.isAdmin || seesAllFacilities(ctx)) return preferred
  return [...ctx.facilityIds].sort().find((f) => can(ctx, 'tenants', f)) ?? null
}
