import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  auditLogs,
  customerLinkMap,
  customerReviewItems,
  facilities,
  files,
  shortTermGuests,
  shortTermStays,
  tenants,
} from '@/db'
import { createTenant } from '@/modules/tenants/server/tenants/service'
import { backfillShortTermGuests, countsForReconciliation } from '@/modules/tenants/server/customers/backfill'
import { ValidationError } from '@/domain/errors'
import type { AccessContext } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

const admin: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('chuyển khách ngắn hạn cũ về hồ sơ chung (P05)', () => {
  let db: DB
  let fa: string
  let fb: string
  const ids: Record<string, string> = {}

  type GuestSeed = { key: string } & Partial<typeof shortTermGuests.$inferInsert>
  async function stay(facilityId: string, guests: GuestSeed[]) {
    const [s] = await db.insert(shortTermStays).values({ facilityId, createdBy: crypto.randomUUID() }).returning()
    for (const { key, ...rest } of guests) {
      const [row] = await db
        .insert(shortTermGuests)
        .values({ fullName: 'x', ...rest, stayId: s.id })
        .returning()
      ids[key] = row.id
    }
    return s
  }
  const guest = async (key: string) =>
    (await db.select().from(shortTermGuests).where(eq(shortTermGuests.id, ids[key])))[0]
  const tenantOf = async (key: string) => (await guest(key)).tenantId
  const state = async (key: string) => (await guest(key)).linkState

  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    await stay(fa, [
      {
        key: 'g1',
        fullName: 'Kim Min Jun',
        nationality: 'Korea',
        idType: 'passport',
        idNumber: 'AB123',
        isPrimary: true,
      },
      { key: 'g2', fullName: 'Người đi cùng' },
    ])
    await stay(fa, [
      {
        key: 'g3',
        fullName: 'JUN MIN KIM',
        nationality: 'Korea',
        idType: 'passport',
        idNumber: 'ab 123',
        isPrimary: true,
      },
    ])
    await stay(fb, [
      {
        key: 'g4',
        fullName: 'Lee Soo Ah',
        nationality: 'Korea',
        idType: 'passport',
        idNumber: 'AB123',
        isPrimary: true,
      },
    ])
    await stay(fb, [{ key: 'g5', fullName: 'Nguyen A', idType: 'cccd', idNumber: '012345678901', isPrimary: true }])
    await stay(fa, [
      { key: 'g6', fullName: 'Mẹ', phone: '0901234567', isPrimary: true },
      { key: 'g7', fullName: 'Con', phone: '0901234567' },
    ])
    await stay(fa, [
      { key: 'g8', fullName: 'Anna Berg', nationality: 'Sweden', idType: 'passport', idNumber: 'SE1', isPrimary: true },
      { key: 'g9', fullName: 'Anna Berg', nationality: 'Sweden', idType: 'passport', idNumber: 'SE1' },
    ])
    await stay(fb, [
      { key: 'g10', fullName: 'Khach A', nationality: 'USA', idType: 'passport', idNumber: 'US9', isPrimary: true },
    ])
  })

  async function seedExisting() {
    const vn = await createTenant(db, admin, {
      kind: 'vietnamese',
      homeFacilityId: fb,
      fullName: 'Nguyễn A',
      phone: '0911111111',
      idNumber: '012345678901',
    })
    const us = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fa,
      fullName: 'Khách A',
      phone: '+14155550100',
      passportNumber: 'US9',
      nationality: 'USA',
    })
    return { vn, us }
  }

  it('nối đúng người, tạo hồ sơ cần bổ sung cho phần còn lại, đưa phần chưa chắc vào hàng chờ, giữ nguyên dữ liệu gốc', async () => {
    const { vn } = await seedExisting()
    const original9 = await guest('g9')
    const report = await backfillShortTermGuests(db, admin, { batchSize: 4 })
    expect(report).toMatchObject({
      completed: true,
      processed: 10,
      linkedExisting: 2,
      createdProfiles: 5,
      pending: 3,
      duplicatesInStay: 1,
      errors: [],
    })
    expect(await tenantOf('g1')).toBe(await tenantOf('g3'))
    expect(await tenantOf('g5')).toBe(vn.id)
    expect(await tenantOf('g6')).not.toBe(await tenantOf('g7'))
    for (const k of ['g4', 'g9', 'g10']) {
      expect(await state(k)).toBe('pending')
      expect(await tenantOf(k)).toBeNull()
    }
    expect(await guest('g9')).toMatchObject({ fullName: original9.fullName, idNumber: 'SE1', isPrimary: false })
    expect(await db.select().from(tenants)).toHaveLength(7)
    expect(await db.select().from(customerLinkMap)).toHaveLength(7)
    const kinds = (await db.select().from(customerReviewItems)).map((r) => r.kind).sort()
    expect(kinds.filter((k) => k === 'id_conflict')).toHaveLength(1)
    expect(kinds.filter((k) => k === 'duplicate_in_stay')).toHaveLength(1)
    expect(kinds.filter((k) => k === 'out_of_scope')).toHaveLength(1)
    const g2 = (
      await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, (await tenantOf('g2'))!))
    )[0]
    expect(g2).toMatchObject({ kind: 'unclassified', profileStatus: 'needs_info', createdVia: 'backfill' })
  })

  it('chép kênh liên hệ của lượt cũ sang hồ sơ người chính, không đè kênh đã có', async () => {
    const s1 = await stay(fa, [
      { key: 'k1', fullName: 'Khách Zalo', isPrimary: true },
      { key: 'k2', fullName: 'Đi cùng' },
    ])
    const s2 = await stay(fa, [{ key: 'k3', fullName: 'Khách đã có kênh', isPrimary: true }])
    await db
      .update(shortTermStays)
      .set({ contactChannel: 'zalo', contactHandle: '@khachA' })
      .where(eq(shortTermStays.id, s1.id))
    await db
      .update(shortTermStays)
      .set({ contactChannel: 'ota', contactHandle: 'BK-9' })
      .where(eq(shortTermStays.id, s2.id))
    const [kept] = await db
      .insert(tenants)
      .values({
        kind: 'unclassified',
        profileStatus: 'needs_info',
        fullName: 'Khách đã có kênh',
        contactChannel: 'line',
        contactHandle: 'cu',
      })
      .returning()
    await db.update(shortTermGuests).set({ tenantId: kept.id }).where(eq(shortTermGuests.id, ids.k3))

    const report = await backfillShortTermGuests(db, admin, {})

    expect(report.contactsCopied).toBe(1)
    const profile = async (key: string) =>
      (
        await db
          .select()
          .from(tenants)
          .where(eq(tenants.id, (await tenantOf(key))!))
      )[0]
    expect(await profile('k1')).toMatchObject({ contactChannel: 'zalo', contactHandle: '@khachA' })
    expect((await profile('k1')).searchText.toLowerCase()).toContain('@khacha')
    expect(await profile('k2')).toMatchObject({ contactHandle: '' })
    expect(await profile('k3')).toMatchObject({ contactChannel: 'line', contactHandle: 'cu' })
    expect((await backfillShortTermGuests(db, admin, {})).contactsCopied).toBe(0)
  })

  it('chạy lại không đổi gì: không hồ sơ mới, không đổi mã, không mục chờ lặp', async () => {
    await seedExisting()
    await backfillShortTermGuests(db, admin, {})
    const snapshot = async () => ({
      counts: await countsForReconciliation(db),
      guests: (await db.select().from(shortTermGuests)).map((g) => [g.id, g.tenantId, g.linkState]).sort(),
      reviews: (await db.select().from(customerReviewItems)).length,
      map: (await db.select().from(customerLinkMap)).length,
    })
    const before = await snapshot()
    const second = await backfillShortTermGuests(db, admin, {})
    expect(second).toMatchObject({ processed: 0, createdProfiles: 0, linkedExisting: 0, pending: 0 })
    expect(await snapshot()).toEqual(before)
  })

  it('áp phạm vi cơ sở của dòng nguồn kể cả khi người chạy là quản trị', async () => {
    const { us } = await seedExisting()
    await backfillShortTermGuests(db, admin, {})
    // g10 ở cơ sở B khớp hồ sơ nhà ở A: không tự nối dù quản trị chạy
    expect(await tenantOf('g10')).toBeNull()
    const [item] = await db.select().from(customerReviewItems).where(eq(customerReviewItems.kind, 'out_of_scope'))
    expect(item).toMatchObject({ tenantAId: us.id, sourceId: ids.g10 })
  })

  it('dòng đã có mã nhưng thiếu bản đồ: bổ sung bản đồ existing_link, giữ nguyên mã đã chọn kể cả khi thiếu giấy tờ', async () => {
    const [t] = await db
      .insert(tenants)
      .values({ kind: 'unclassified', profileStatus: 'needs_info', fullName: 'Khách chọn tay' })
      .returning()
    await db.update(shortTermGuests).set({ tenantId: t.id }).where(eq(shortTermGuests.id, ids.g2))
    const report = await backfillShortTermGuests(db, admin, {})
    expect(report.mapAdded).toBe(1)
    expect(await tenantOf('g2')).toBe(t.id)
    const [m] = await db.select().from(customerLinkMap).where(eq(customerLinkMap.sourceId, ids.g2))
    expect(m).toMatchObject({ tenantId: t.id, method: 'existing_link' })
  })

  it('bản đồ lệch đích hoặc dòng mất liên kết: giữ nguyên, đưa đối chiếu một lần', async () => {
    const mk = async (n: string) =>
      (
        await db.insert(tenants).values({ kind: 'unclassified', profileStatus: 'needs_info', fullName: n }).returning()
      )[0]
    const [t1, t2] = [await mk('a'), await mk('b')]
    await db.update(shortTermGuests).set({ tenantId: t1.id }).where(eq(shortTermGuests.id, ids.g2))
    await db.insert(customerLinkMap).values([
      {
        sourceTable: 'short_term_guests',
        sourceId: ids.g2,
        tenantId: t2.id,
        method: 'manual',
        batchId: crypto.randomUUID(),
      },
      {
        sourceTable: 'short_term_guests',
        sourceId: ids.g1,
        tenantId: t2.id,
        method: 'manual',
        batchId: crypto.randomUUID(),
      },
    ])
    const report = await backfillShortTermGuests(db, admin, {})
    expect(report.mapMismatches).toBe(2)
    expect(await tenantOf('g2')).toBe(t1.id)
    expect(await tenantOf('g1')).toBeNull()
    const [m] = await db.select().from(customerLinkMap).where(eq(customerLinkMap.sourceId, ids.g1))
    expect(m.tenantId).toBe(t2.id)
    expect(
      (await db.select().from(customerReviewItems).where(eq(customerReviewItems.kind, 'map_mismatch'))).length,
    ).toBe(2)
    await backfillShortTermGuests(db, admin, {})
    expect(
      (await db.select().from(customerReviewItems).where(eq(customerReviewItems.kind, 'map_mismatch'))).length,
    ).toBe(2)
  })

  it('hồ sơ phụ do cách làm cũ (dòng có giấy tờ nhưng hồ sơ không có) được đưa vào đối chiếu, không sửa gì', async () => {
    const [t] = await db
      .insert(tenants)
      .values({ kind: 'unclassified', profileStatus: 'needs_info', fullName: 'Anna Berg', createdVia: 'backfill' })
      .returning()
    await db.update(shortTermGuests).set({ tenantId: t.id }).where(eq(shortTermGuests.id, ids.g9))
    await db.insert(customerLinkMap).values({
      sourceTable: 'short_term_guests',
      sourceId: ids.g9,
      tenantId: t.id,
      method: 'new_profile',
      batchId: crypto.randomUUID(),
    })
    const before = await guest('g9')
    await backfillShortTermGuests(db, admin, {})
    await backfillShortTermGuests(db, admin, {})
    expect(await guest('g9')).toEqual(before)
    const items = await db.select().from(customerReviewItems).where(eq(customerReviewItems.sourceId, ids.g9))
    expect(items.filter((i) => i.kind === 'duplicate_in_stay')).toHaveLength(1)
  })

  it('chạy thử không ghi gì (kể cả audit và hàng chờ) và báo cáo đúng như chạy thật', async () => {
    await seedExisting()
    const before = await countsForReconciliation(db)
    const auditBefore = (await db.select().from(auditLogs)).length
    const dry = await backfillShortTermGuests(db, admin, { dryRun: true })
    expect(dry.processed).toBe(10)
    expect(await countsForReconciliation(db)).toEqual(before)
    expect(await db.select().from(customerLinkMap)).toHaveLength(0)
    expect(await db.select().from(customerReviewItems)).toHaveLength(0)
    expect((await db.select().from(auditLogs)).length).toBe(auditBefore)
    const real = await backfillShortTermGuests(db, admin, {})
    expect({ ...real, batchId: '' }).toEqual({ ...dry, batchId: '' })
  })

  it('đối soát: chỉ số hồ sơ khách tăng đúng số tạo mới, mọi số khác và tệp ảnh giữ nguyên', async () => {
    await seedExisting()
    await db.insert(files).values({
      storageKey: 'k',
      contentType: 'image/jpeg',
      ownerType: 'short_term_guest_document',
      ownerId: ids.g1,
    })
    const before = await countsForReconciliation(db)
    const report = await backfillShortTermGuests(db, admin, {})
    const after = await countsForReconciliation(db)
    expect(after.tenants).toBe(before.tenants + report.createdProfiles)
    expect({ ...after, tenants: 0 }).toEqual({ ...before, tenants: 0 })
    expect(after.filesByOwner).toEqual({ short_term_guest_document: 1 })
  })

  it('chạy thử → ghi một lô → ngắt → có dòng mới → chạy tiếp cùng mã đợt → chạy lại: giữ mã đã nối, lần cuối không đổi', async () => {
    await seedExisting()
    const dry = await backfillShortTermGuests(db, admin, { dryRun: true, batchSize: 3 })
    expect(dry.completed).toBe(true)
    const first = await backfillShortTermGuests(db, admin, { batchSize: 3, maxBatches: 1 })
    expect(first).toMatchObject({ completed: false, processed: 3 })
    const linkedBefore = new Map((await db.select().from(shortTermGuests)).map((g) => [g.id, g.tenantId]))
    await stay(fa, [
      { key: 'g11', fullName: 'Mới đến', nationality: 'Japan', idType: 'passport', idNumber: 'JP7', isPrimary: true },
    ])
    const rest = await backfillShortTermGuests(db, admin, { batchSize: 3, batchId: first.batchId })
    expect(rest.completed).toBe(true)
    expect(rest.processed).toBe(8)
    for (const [id, t] of linkedBefore)
      if (t) expect((await db.select().from(shortTermGuests).where(eq(shortTermGuests.id, id)))[0].tenantId).toBe(t)
    expect(await tenantOf('g11')).not.toBeNull()
    const again = await backfillShortTermGuests(db, admin, {})
    expect(again).toMatchObject({ processed: 0, createdProfiles: 0, pending: 0 })
  })

  it('lọc theo cơ sở và kiểm tra kích thước lô', async () => {
    await backfillShortTermGuests(db, admin, { facilityIds: [fb] })
    expect(await tenantOf('g1')).toBeNull()
    expect(await tenantOf('g5')).not.toBeNull()
    await expect(backfillShortTermGuests(db, admin, { batchSize: 0 })).rejects.toBeInstanceOf(ValidationError)
  })
})
