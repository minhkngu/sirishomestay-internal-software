import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { facilities, shortTermGuests, shortTermStays } from '@/db'
import type { DB } from '@/db/client'
import { canViewOnRecord, type AccessContext } from '@/domain/access'
import { z } from 'zod'

/** Một dòng của danh bạ khách ngắn hạn cũ đã nối với hồ sơ khách; ảnh giấy tờ cũ treo vào `guestId`. */
export type LinkedGuestRecord = {
  stayId: string
  guestId: string
  facilityName: string | null
  checkInDate: string | null
}

/**
 * Các dòng danh bạ khách ngắn hạn cũ đã nối với một khách, mới nhất trước, chỉ thuộc cơ sở người xem được xem.
 * Dữ liệu cũ chỉ để tra cứu (ảnh giấy tờ, tiền dư gắn dòng cũ); không tạo thêm dòng mới.
 */
export async function listLinkedGuestRecords(
  db: DB,
  ctx: AccessContext,
  tenantId: string,
): Promise<LinkedGuestRecord[]> {
  const rows = await db
    .select({
      stayId: shortTermStays.id,
      guestId: shortTermGuests.id,
      facilityId: shortTermStays.facilityId,
      facilityName: facilities.name,
      checkInDate: shortTermStays.checkInDate,
      createdAt: shortTermStays.createdAt,
    })
    .from(shortTermGuests)
    .innerJoin(shortTermStays, eq(shortTermStays.id, shortTermGuests.stayId))
    .leftJoin(facilities, eq(facilities.id, shortTermStays.facilityId))
    .where(eq(shortTermGuests.tenantId, tenantId))
  return rows
    .filter((r) => canViewOnRecord(ctx, 'tenants', r.facilityId, 'all_facilities'))
    .sort(
      (a, b) =>
        (b.checkInDate ?? '').localeCompare(a.checkInDate ?? '') || b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .map((r) => ({
      stayId: r.stayId,
      guestId: r.guestId,
      facilityName: r.facilityName,
      checkInDate: r.checkInDate,
    }))
}

/**
 * Hồ sơ khách của một dòng danh bạ cũ (người chính trước), để chuyển link cũ. `null` khi mã sai, chưa nối hồ sơ
 * hoặc người xem không có quyền Khách hàng tại cơ sở của dòng đó.
 */
export async function findTenantOfLegacyStay(db: DB, ctx: AccessContext, stayId: string): Promise<string | null> {
  if (!z.uuid().safeParse(stayId).success) return null
  const [row] = await db
    .select({ tenantId: shortTermGuests.tenantId, facilityId: shortTermStays.facilityId })
    .from(shortTermGuests)
    .innerJoin(shortTermStays, eq(shortTermStays.id, shortTermGuests.stayId))
    .where(and(eq(shortTermStays.id, stayId), isNotNull(shortTermGuests.tenantId)))
    .orderBy(desc(shortTermGuests.isPrimary), shortTermGuests.createdAt)
    .limit(1)
  if (!row || !canViewOnRecord(ctx, 'tenants', row.facilityId, 'all_facilities')) return null
  return row.tenantId
}
