import { beforeEach, describe, expect, it } from 'vitest'
import { appSettings, customerLinkMap, facilities, shortTermGuests, shortTermStays, tenants } from '@/db'
import type { DB } from '@/db/client'
import { SHARED_CUSTOMERS_KEY } from '@/modules/tenants/domain/shared-customers'
import { measureCustomerBaseline } from '@/modules/tenants/server/customers/baseline'
import { createTestDb } from '../helpers/db'

describe('P01 · số liệu nền trước chuyển đổi (chỉ đọc)', () => {
  let db: DB
  let fa: string
  let fb: string

  async function stay(facilityId: string | null, guests: Partial<typeof shortTermGuests.$inferInsert>[]) {
    const [s] = await db.insert(shortTermStays).values({ facilityId, createdBy: crypto.randomUUID() }).returning()
    const rows = []
    for (const g of guests) {
      const [r] = await db
        .insert(shortTermGuests)
        .values({ fullName: 'x', ...g, stayId: s.id })
        .returning()
      rows.push(r)
    }
    return { stay: s, guests: rows }
  }

  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
  })

  it('đếm lượt không/nhiều người chính, lượt chưa có toà, giấy tờ trùng và khác quốc tịch, theo cơ sở', async () => {
    await stay(fa, [
      { isPrimary: true, idType: 'passport', idNumber: 'AB1', nationality: 'Korea' },
      { fullName: 'đi cùng' },
    ])
    await stay(fa, [{ idType: 'passport', idNumber: 'ab 1', nationality: 'Japan' }]) // không có người chính, cùng số khác quốc tịch
    await stay(fb, [{ isPrimary: true }, { isPrimary: true }]) // hai người chính
    await stay(null, [{ isPrimary: true }])
    const r = await measureCustomerBaseline(db)
    expect(r.totals).toMatchObject({
      stays: 4,
      guests: 6,
      staysWithoutPrimary: 1,
      staysWithMultiplePrimary: 1,
      staysWithoutFacility: 1,
      guestsWithoutId: 4,
      duplicateIdGroups: 1,
      duplicateIdGroupsDifferentNationality: 1,
      guestsUnlinked: 6,
    })
    expect(r.byFacility[fa]).toMatchObject({ stays: 2, guests: 3 })
    expect(r.byFacility[fb]).toMatchObject({ stays: 1, guests: 2 })
    expect(r.byFacility['none']).toMatchObject({ stays: 1, guests: 1 })
    expect(r.exceptions.staysWithoutPrimary).toHaveLength(1)
    expect(r.exceptions.staysWithMultiplePrimary).toHaveLength(1)
  })

  it('3 trạng thái của cờ: thiếu khoá, danh sách cơ sở, all', async () => {
    expect((await measureCustomerBaseline(db)).flag).toEqual({ state: 'missing', facilityIds: [] })
    await db.insert(appSettings).values({ key: SHARED_CUSTOMERS_KEY, value: [fa] })
    expect((await measureCustomerBaseline(db)).flag).toEqual({ state: 'list', facilityIds: [fa] })
    await db.update(appSettings).set({ value: 'all' })
    expect((await measureCustomerBaseline(db)).flag).toEqual({ state: 'all', facilityIds: [] })
  })

  it('bản đồ: dòng nối thiếu bản đồ, bản đồ thiếu liên kết, lệch đích, hồ sơ phụ do R5 cũ', async () => {
    const mk = async (n: string) =>
      (
        await db
          .insert(tenants)
          .values({ kind: 'unclassified', fullName: n, profileStatus: 'needs_info', createdVia: 'backfill' })
          .returning()
      )[0]
    const [t1, t2, t3] = [await mk('a'), await mk('b'), await mk('c')]
    const s = await stay(fa, [
      { tenantId: t1.id, isPrimary: true }, // nối, thiếu bản đồ
      { tenantId: t2.id, idType: 'passport', idNumber: 'ZZ9' }, // hồ sơ không có giấy tờ nhưng dòng có số: hồ sơ phụ R5
      {}, // chưa nối, có bản đồ (mất liên kết)
      { tenantId: t3.id }, // bản đồ trỏ đích khác
    ])
    await db.insert(customerLinkMap).values([
      {
        sourceTable: 'short_term_guests',
        sourceId: s.guests[2].id,
        tenantId: t1.id,
        method: 'new_profile',
        batchId: crypto.randomUUID(),
      },
      {
        sourceTable: 'short_term_guests',
        sourceId: s.guests[3].id,
        tenantId: t1.id,
        method: 'new_profile',
        batchId: crypto.randomUUID(),
      },
    ])
    const r = await measureCustomerBaseline(db)
    expect(r.totals).toMatchObject({
      linkedWithoutMap: 2,
      mapWithoutLink: 1,
      mapMismatch: 1,
      secondaryProfilesFromR5: 1,
      guestsLinked: 3,
      mapRows: 2,
    })
    expect(r.exceptions.mapMismatch).toEqual([s.guests[3].id])
  })

  it('không ghi gì và báo cáo không chứa tên hay giấy tờ', async () => {
    await stay(fa, [{ isPrimary: true, fullName: 'Nguyễn Văn Bí Mật', idType: 'cccd', idNumber: '012345678901' }])
    const before = await db.select().from(shortTermGuests)
    const json = JSON.stringify(await measureCustomerBaseline(db))
    expect(json).not.toContain('Bí Mật')
    expect(json).not.toContain('012345678901')
    expect(await db.select().from(shortTermGuests)).toEqual(before)
  })
})
