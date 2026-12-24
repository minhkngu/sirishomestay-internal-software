import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  customerReviewItems,
  facilities,
  files,
  leases,
  rooms,
  shortTermGuests,
  shortTermStays,
  tenants,
  tenantWalletEntries,
} from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { listLinkedGuestRecords } from '@/modules/tenants/server/customers/history'
import { archiveTenant, deleteTenants, searchTenants } from '@/modules/tenants/server/tenants/service'
import { searchCustomers } from '@/modules/tenants/server/customers/service'
import { createTestDb } from '../helpers/db'

const ctxOf = (perms: string[], facilityIds: string[], isAdmin = false): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'x@x.com',
  fullName: 'X',
  permissions: new Set(perms as never),
  facilityIds: new Set(facilityIds),
  isAdmin,
})

describe('danh bạ cũ đã nối theo quyền, lưu trữ và chặn xoá hồ sơ khách (P09)', () => {
  let db: DB
  let fa: string
  let fb: string
  let roomA: string
  let t: typeof tenants.$inferSelect
  const admin = ctxOf(['settings'], [], true)

  async function stay(facilityId: string, tenantId: string, status: 'checked_in' | 'checked_out' = 'checked_out') {
    const [s] = await db
      .insert(shortTermStays)
      .values({ facilityId, createdBy: admin.userId, status, checkInDate: '2026-02-01', checkOutDate: '2026-02-05' })
      .returning()
    await db.insert(shortTermGuests).values({ stayId: s.id, fullName: 'Kim', tenantId, isPrimary: true })
    return s
  }

  beforeEach(async () => {
    db = await createTestDb()
    ;[{ id: fa }, { id: fb }] = await db
      .insert(facilities)
      .values([
        { code: 'A', name: 'A' },
        { code: 'B', name: 'B' },
      ])
      .returning()
    roomA = (await db.insert(rooms).values({ facilityId: fa, code: '101' }).returning())[0].id
    ;[t] = await db
      .insert(tenants)
      .values({
        kind: 'foreign',
        homeFacilityId: fa,
        fullName: 'Kim',
        nationality: 'Korea',
        passportNumber: 'P1',
        phone: '+82101',
        searchText: 'kim p1 82101',
      })
      .returning()
  })

  it('dòng danh bạ cũ đã nối chỉ gồm dòng thuộc cơ sở người xem được xem', async () => {
    await stay(fa, t.id)
    await stay(fb, t.id)
    expect(await listLinkedGuestRecords(db, admin, t.id)).toHaveLength(2)
    const onlyA = await listLinkedGuestRecords(db, ctxOf(['tenants'], [fa]), t.id)
    expect(onlyA).toHaveLength(1)
    expect(onlyA[0].facilityName).toBe('A')
  })

  it('lưu trữ: ẩn khỏi ô chọn khách, giữ lượt ở; khôi phục thì hiện lại; không đổi dữ liệu khác', async () => {
    const s = await stay(fa, t.id)
    const ctx = ctxOf(['tenants', 'contracts'], [fa])
    expect((await searchCustomers(db, ctx, { q: 'Kim', purpose: 'stay', facilityId: fa })).map((p) => p.id)).toContain(
      t.id,
    )
    await archiveTenant(db, ctx, t.id, true)
    expect(await searchCustomers(db, ctx, { q: 'Kim', purpose: 'stay', facilityId: fa })).toEqual([])
    expect((await searchTenants(db, ctx, { limit: null })).find((x) => x.id === t.id)?.archivedAt).toBeTruthy()
    const [g] = await db.select().from(shortTermGuests).where(eq(shortTermGuests.stayId, s.id))
    expect(g.tenantId).toBe(t.id)
    await archiveTenant(db, ctx, t.id, false)
    expect((await searchCustomers(db, ctx, { q: 'Kim', purpose: 'stay', facilityId: fa })).map((p) => p.id)).toContain(
      t.id,
    )
  })

  it('không lưu trữ khi còn hợp đồng hiệu lực; người không có quyền Khách hàng không lưu trữ được', async () => {
    await db.insert(leases).values({
      code: 'L2',
      roomId: roomA,
      tenantId: t.id,
      startDate: '2026-03-01',
      endDate: '2026-12-31',
      monthlyRent: 1000,
      depositAmount: 0,
      status: 'active',
    } as never)
    await expect(archiveTenant(db, admin, t.id, true)).rejects.toThrow(/hợp đồng đang hiệu lực/)
    await expect(archiveTenant(db, ctxOf(['tenants'], [fa]), t.id, true)).rejects.toThrow()
    const [row] = await db.select().from(tenants).where(eq(tenants.id, t.id))
    expect(row.archivedAt).toBeNull()
  })

  it('dòng danh bạ cũ còn ghi "đang ở" không chặn lưu trữ: không còn màn trả phòng', async () => {
    await stay(fa, t.id, 'checked_in')
    expect((await archiveTenant(db, admin, t.id, true)).archivedAt).toBeTruthy()
  })

  it('xoá bị chặn khi hồ sơ có ví, giấy tờ, mục đối chiếu hoặc lượt ở; hồ sơ trống vẫn xoá được', async () => {
    const [free] = await db
      .insert(tenants)
      .values({
        kind: 'foreign',
        homeFacilityId: fa,
        fullName: 'Trống',
        nationality: 'Korea',
        passportNumber: 'P2',
        phone: '+82102',
      })
      .returning()
    await expect(deleteTenants(db, admin, [free.id])).resolves.toBe(1)

    const make = async (name: string, passport: string) =>
      (
        await db
          .insert(tenants)
          .values({
            kind: 'foreign',
            homeFacilityId: fa,
            fullName: name,
            nationality: 'Korea',
            passportNumber: passport,
            phone: `+8210${passport}`,
          })
          .returning()
      )[0]
    const withWallet = await make('Ví', 'P3')
    await db.insert(tenantWalletEntries).values({
      tenantId: withWallet.id,
      facilityId: fa,
      amount: 100,
      kind: 'credit',
      date: '2026-01-01',
      sourceKey: 'k1',
    } as never)
    const withFile = await make('Tệp', 'P4')
    await db.insert(files).values({
      storageKey: 'k',
      name: 'cccd.jpg',
      contentType: 'image/jpeg',
      ownerType: 'tenant_document',
      ownerId: withFile.id,
    } as never)
    const withReview = await make('Chờ', 'P5')
    await db.insert(customerReviewItems).values({ kind: 'missing_info', tenantAId: withReview.id })
    for (const x of [withWallet, withFile, withReview]) {
      await expect(deleteTenants(db, admin, [x.id])).rejects.toBeInstanceOf(ValidationError)
      expect(await db.select().from(tenants).where(eq(tenants.id, x.id))).toHaveLength(1)
    }
    await stay(fa, t.id)
    await expect(deleteTenants(db, admin, [t.id])).rejects.toThrow(/Lưu trữ/)
  })
})
