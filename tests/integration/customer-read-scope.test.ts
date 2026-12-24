import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, files, leases, rooms, shortTermGuests, shortTermStays, tenants } from '@/db'
import '@/modules/registrations'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { getExpiringVisas } from '@/modules/dashboard/server/dashboard/service'
import { listFiles } from '@/modules/platform/server/files/service'
import { searchCustomers } from '@/modules/tenants/server/customers/service'
import { getTenant, searchTenants } from '@/modules/tenants/server/tenants/service'
import { createTestDb } from '../helpers/db'

const ctxOf = (perms: string[], facilityIds: string[], isAdmin = false): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'x@x.com',
  fullName: 'X',
  permissions: new Set(perms as never),
  facilityIds: new Set(facilityIds),
  isAdmin,
})

/**
 * Quét các chỗ đọc hồ sơ khách (P10): khách nhà ở cơ sở A, từng ở ngắn hạn tại B.
 * Người chỉ thuộc B thấy khách qua bộ chọn tối thiểu, không thấy hồ sơ đầy đủ, giấy tờ, lịch sử cơ sở khác.
 */
describe('phạm vi đọc hồ sơ khách dùng chung (P10)', () => {
  let db: DB
  let fa: string
  let fb: string
  let t: typeof tenants.$inferSelect
  const admin = ctxOf(['settings'], [], true)

  beforeEach(async () => {
    db = await createTestDb()
    ;[{ id: fa }, { id: fb }] = await db
      .insert(facilities)
      .values([
        { code: 'A', name: 'A' },
        { code: 'B', name: 'B' },
      ])
      .returning()
    ;[t] = await db
      .insert(tenants)
      .values({
        kind: 'foreign',
        homeFacilityId: fa,
        fullName: 'Kim Seo',
        nationality: 'Korea',
        passportNumber: 'P9',
        phone: '+82109',
        visaExpiry: '2026-12-30',
        searchText: 'kim seo p9 82109',
      })
      .returning()
    const [s] = await db
      .insert(shortTermStays)
      .values({
        facilityId: fb,
        createdBy: admin.userId,
        status: 'checked_out',
        checkInDate: '2026-02-01',
        checkOutDate: '2026-02-05',
      })
      .returning()
    await db.insert(shortTermGuests).values({ stayId: s.id, fullName: 'Kim Seo', tenantId: t.id, isPrimary: true })
    await db.insert(files).values({
      storageKey: 'k9',
      name: 'passport.jpg',
      contentType: 'image/jpeg',
      ownerType: 'tenant_document',
      ownerId: t.id,
      confirmedAt: new Date(),
    } as never)
  })

  it('người cơ sở B: bộ chọn thấy khách (qua lần tham gia) nhưng danh sách, chi tiết và giấy tờ thì không', async () => {
    const staffB = ctxOf(['tenants', 'contracts'], [fb])
    const picks = await searchCustomers(db, staffB, { q: 'Kim', purpose: 'stay', facilityId: fb })
    expect(picks.map((p) => p.id)).toEqual([t.id])
    expect(Object.keys(picks[0]).sort()).not.toContain('visaExpiry')
    expect(await searchTenants(db, staffB, { limit: null })).toEqual([])
    await expect(getTenant(db, staffB, t.id)).rejects.toThrow()
    await expect(listFiles(db, staffB, 'tenant_document', t.id)).rejects.toThrow()
  })

  it('người cơ sở nhà A vẫn thấy đủ hồ sơ và giấy tờ', async () => {
    const staffA = ctxOf(['tenants', 'contracts'], [fa])
    expect((await searchTenants(db, staffA, { limit: null })).map((x) => x.id)).toEqual([t.id])
    expect((await getTenant(db, staffA, t.id)).passportNumber).toBe('P9')
    expect(await listFiles(db, staffA, 'tenant_document', t.id)).toHaveLength(1)
  })

  it('nhắc visa chỉ tính khách đang ở theo hợp đồng trong phạm vi người xem; lượt ngắn hạn cơ sở khác không kéo tên sang', async () => {
    const [room] = await db.insert(rooms).values({ facilityId: fa, code: '101' }).returning()
    await db.insert(leases).values({
      code: 'L9',
      roomId: room.id,
      tenantId: t.id,
      startDate: '2026-03-01',
      endDate: '2027-12-31',
      monthlyRent: 1000,
      depositAmount: 0,
      status: 'active',
    } as never)
    const staffB = ctxOf(['tenants', 'contracts'], [fb])
    expect(await getExpiringVisas(db, staffB, '2026-12-23')).toEqual([])
    const staffA = ctxOf(['tenants', 'contracts'], [fa])
    expect((await getExpiringVisas(db, staffA, '2026-12-23')).map((v) => v.tenantId)).toEqual([t.id])
  })

  it('cơ sở đã đóng: người dùng thường không còn thấy khách qua lần tham gia, người xem tất cả cơ sở vẫn thấy', async () => {
    await db.update(facilities).set({ isActive: false }).where(eq(facilities.id, fb))
    const staffB = ctxOf(['tenants'], [fb])
    expect(await searchCustomers(db, staffB, { q: 'Kim', purpose: 'stay', facilityId: fb })).toEqual([])
    expect((await searchCustomers(db, admin, { q: 'Kim', purpose: 'stay' })).map((p) => p.id)).toEqual([t.id])
  })
})
