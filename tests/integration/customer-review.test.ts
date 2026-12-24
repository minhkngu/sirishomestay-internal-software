import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  auditLogs,
  customerLinkMap,
  customerMerges,
  customerReviewItems,
  facilities,
  files,
  shortTermGuests,
  shortTermStays,
  tenants,
  tenantWalletEntries,
  userProfiles,
} from '@/db'
import { NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { decideReview, listReviewItems, mergeCustomers, revertMerge } from '@/modules/tenants/server/customers/review'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

describe('hàng chờ đối chiếu, gộp và hoàn tác (P08)', () => {
  let db: DB
  let fa: string
  let fb: string
  let reviewer: AccessContext
  let reviewer2: AccessContext
  let outsider: AccessContext
  let tenantsOnlyB: AccessContext
  let tenantT: typeof tenants.$inferSelect

  const ctxOf = (id: string, perms: string[], facilityIds: string[], isAdmin = false): AccessContext => ({
    userId: id,
    email: `${id}@x.com`,
    fullName: 'N',
    permissions: new Set(perms as never),
    facilityIds: new Set(facilityIds),
    isAdmin,
  })

  async function stayWith(facilityId: string, guests: Partial<typeof shortTermGuests.$inferInsert>[]) {
    const [s] = await db.insert(shortTermStays).values({ facilityId, createdBy: reviewer.userId }).returning()
    const rows = []
    for (const g of guests) {
      const [r] = await db
        .insert(shortTermGuests)
        .values({ fullName: 'Kim', nationality: 'Korea', idType: 'passport', idNumber: 'P111', ...g, stayId: s.id })
        .returning()
      rows.push(r)
    }
    return { stay: s, rows }
  }
  const guest = async (id: string) => (await db.select().from(shortTermGuests).where(eq(shortTermGuests.id, id)))[0]
  const item = async (id: string) =>
    (await db.select().from(customerReviewItems).where(eq(customerReviewItems.id, id)))[0]

  /** Một lượt có hai dòng cùng một người: dòng đầu đã nối, dòng sau chờ đối chiếu. */
  async function duplicateScenario() {
    const { stay, rows } = await stayWith(fa, [{ isPrimary: true }, { isPrimary: false, linkState: 'pending' }])
    await db.update(shortTermGuests).set({ tenantId: tenantT.id }).where(eq(shortTermGuests.id, rows[0].id))
    await db.insert(customerLinkMap).values({
      sourceTable: 'short_term_guests',
      sourceId: rows[0].id,
      tenantId: tenantT.id,
      method: 'strong_id',
      batchId: crypto.randomUUID(),
    })
    const [it] = await db
      .insert(customerReviewItems)
      .values({
        kind: 'duplicate_in_stay',
        tenantAId: tenantT.id,
        sourceTable: 'short_term_guests',
        sourceId: rows[1].id,
        stayId: stay.id,
        evidence: { otherGuestId: rows[0].id },
      })
      .returning()
    return { stay, first: rows[0], second: rows[1], it }
  }

  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    const r1 = crypto.randomUUID()
    const r2 = crypto.randomUUID()
    await db.insert(userProfiles).values([
      { id: r1, email: 'r1@x.com', fullName: 'R1', isActive: true },
      { id: r2, email: 'r2@x.com', fullName: 'R2', isActive: true },
    ])
    reviewer = ctxOf(r1, ['tenants'], [fa])
    reviewer2 = ctxOf(r2, ['tenants'], [fa])
    outsider = ctxOf(crypto.randomUUID(), ['tenants'], [fb])
    tenantsOnlyB = ctxOf(crypto.randomUUID(), [], [fa])
    ;[tenantT] = await db
      .insert(tenants)
      .values({
        kind: 'foreign',
        profileStatus: 'needs_info',
        homeFacilityId: fa,
        fullName: 'Kim',
        nationality: 'Korea',
        passportNumber: 'P111',
      })
      .returning()
  })

  it('chỉ người sửa được hồ sơ ở cơ sở liên quan thấy và xử lý mục; người khác như không tồn tại', async () => {
    const { it: row } = await duplicateScenario()
    expect((await listReviewItems(db, reviewer)).map((i) => i.id)).toEqual([row.id])
    expect(await listReviewItems(db, outsider)).toEqual([])
    expect(await listReviewItems(db, tenantsOnlyB)).toEqual([])
    await expect(decideReview(db, outsider, row.id, { decision: 'kept_separate', note: 'x' })).rejects.toBeInstanceOf(
      NotFoundError,
    )
    expect((await item(row.id)).status).toBe('open')
    const view = (await listReviewItems(db, reviewer))[0]
    // bằng chứng đã che số giấy tờ
    expect(JSON.stringify(view)).not.toContain('"P111"')
    expect(view.subjects.map((s) => s.idMasked)).toContain('•••••P111')
    expect(view.actions.map((a) => a.action.decision)).toEqual(['same_person', 'same_person', 'two_people'])
  })

  it('trùng cùng lượt, cùng một người: giữ một dòng chính, dòng kia thành trùng đã xác nhận, ảnh vẫn ở chủ cũ', async () => {
    const { first, second, it: row } = await duplicateScenario()
    const [f1, f2] = await db
      .insert(files)
      .values([
        { storageKey: 'k1', contentType: 'image/jpeg', ownerType: 'short_term_guest_document', ownerId: first.id },
        { storageKey: 'k2', contentType: 'image/jpeg', ownerType: 'short_term_guest_document', ownerId: second.id },
      ])
      .returning()
    await decideReview(db, reviewer, row.id, {
      decision: 'same_person',
      keepGuestId: first.id,
      note: 'Cùng một hộ chiếu',
    })
    const [a, b] = [await guest(first.id), await guest(second.id)]
    expect(a).toMatchObject({ tenantId: tenantT.id, linkState: 'normal', isPrimary: true })
    expect(b).toMatchObject({
      tenantId: null,
      linkState: 'duplicate_confirmed',
      duplicateOfGuestId: first.id,
      isPrimary: false,
    })
    const owners = (await db.select().from(files)).map((f) => [f.id, f.ownerId])
    expect(owners).toEqual(
      expect.arrayContaining([
        [f1.id, first.id],
        [f2.id, second.id],
      ]),
    )
    const done = await item(row.id)
    expect(done).toMatchObject({
      status: 'resolved',
      decision: 'same_person',
      decidedBy: reviewer.userId,
      note: 'Cùng một hộ chiếu',
    })
    expect(done.decidedAt).toBeInstanceOf(Date)
    const rows = await db.select().from(shortTermGuests).where(eq(shortTermGuests.stayId, first.stayId))
    expect(rows.filter((r) => r.isPrimary && r.linkState !== 'duplicate_confirmed')).toHaveLength(1)
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.entity, 'customer_review'))
    expect(audit).toHaveLength(1)
  })

  it('chọn dòng đang chờ làm dòng chính: nhận mã khách, kế thừa vai trò chính, dòng cũ thành bản trùng', async () => {
    const { first, second, it: row } = await duplicateScenario()
    await decideReview(db, reviewer, row.id, {
      decision: 'same_person',
      keepGuestId: second.id,
      note: 'Ảnh dòng sau rõ hơn',
    })
    expect(await guest(second.id)).toMatchObject({ tenantId: tenantT.id, linkState: 'normal', isPrimary: true })
    expect(await guest(first.id)).toMatchObject({
      tenantId: null,
      linkState: 'duplicate_confirmed',
      duplicateOfGuestId: second.id,
      isPrimary: false,
    })
    const maps = await db.select().from(customerLinkMap)
    expect(maps.map((m) => m.sourceId)).toEqual([second.id])
  })

  it('hai người khác nhau: cần giấy tờ đúng; giấy tờ vẫn trùng thì không đổi gì, giấy tờ mới thì tách thành hồ sơ riêng', async () => {
    const { second, it: row } = await duplicateScenario()
    await expect(
      decideReview(db, reviewer, row.id, { decision: 'two_people', note: 'Khác người' }),
    ).rejects.toBeInstanceOf(ValidationError)
    await expect(
      decideReview(db, reviewer, row.id, { decision: 'two_people', note: 'Khác người', idNumber: 'P111' }),
    ).rejects.toBeInstanceOf(ValidationError)
    expect(await guest(second.id)).toMatchObject({ tenantId: null, linkState: 'pending', idNumber: 'P111' })
    expect((await item(row.id)).status).toBe('open')
    await decideReview(db, reviewer, row.id, { decision: 'two_people', note: 'Khác người', idNumber: 'P222' })
    const fixed = await guest(second.id)
    expect(fixed.linkState).toBe('normal')
    expect(fixed.tenantId).not.toBeNull()
    expect(fixed.tenantId).not.toBe(tenantT.id)
    expect((await item(row.id)).decision).toBe('two_people')
  })

  it('hai người cùng quyết định một mục: chỉ một quyết định được ghi', async () => {
    const { first, it: row } = await duplicateScenario()
    const results = await Promise.allSettled([
      decideReview(db, reviewer, row.id, { decision: 'same_person', keepGuestId: first.id, note: 'A' }),
      decideReview(db, reviewer2, row.id, { decision: 'same_person', keepGuestId: first.id, note: 'B' }),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entity, 'customer_review'))).toHaveLength(1)
    expect(['A', 'B']).toContain((await item(row.id)).note)
  })

  it('xung đột giấy tờ hoặc ngoài phạm vi: xác nhận nối vào hồ sơ trong mục, không nối được vào hồ sơ ngoài mục', async () => {
    const { stay, rows } = await stayWith(fa, [{ linkState: 'pending', idNumber: 'P777' }])
    const [other] = await db
      .insert(tenants)
      .values({
        kind: 'foreign',
        profileStatus: 'needs_info',
        homeFacilityId: fa,
        fullName: 'Khác',
        passportNumber: 'P888',
      })
      .returning()
    const [it] = await db
      .insert(customerReviewItems)
      .values({
        kind: 'id_conflict',
        tenantAId: tenantT.id,
        sourceTable: 'short_term_guests',
        sourceId: rows[0].id,
        stayId: stay.id,
      })
      .returning()
    await expect(
      decideReview(db, reviewer, it.id, { decision: 'linked', tenantId: other.id, note: 'x' }),
    ).rejects.toBeInstanceOf(ValidationError)
    await decideReview(db, reviewer, it.id, { decision: 'linked', tenantId: tenantT.id, note: 'Đã xem ảnh hộ chiếu' })
    expect(await guest(rows[0].id)).toMatchObject({ tenantId: tenantT.id, linkState: 'normal' })
    expect((await db.select().from(customerLinkMap))[0]).toMatchObject({ tenantId: tenantT.id, method: 'manual' })
  })

  describe('gộp hồ sơ', () => {
    let dup: typeof tenants.$inferSelect
    beforeEach(async () => {
      ;[dup] = await db
        .insert(tenants)
        .values({
          kind: 'unclassified',
          profileStatus: 'needs_info',
          homeFacilityId: fa,
          fullName: 'Kim',
          phone: '+84909999999',
          email: 'kim@x.com',
        })
        .returning()
    })

    it('gộp chuyển dòng lượt và bản đồ, điền chỗ trống, lưu trữ nguồn; hoàn tác trả đúng các dòng đó', async () => {
      const { rows } = await stayWith(fa, [{ tenantId: dup.id }])
      await db.insert(customerLinkMap).values({
        sourceTable: 'short_term_guests',
        sourceId: rows[0].id,
        tenantId: dup.id,
        method: 'new_profile',
        batchId: crypto.randomUUID(),
      })
      const merge = await mergeCustomers(db, reviewer, {
        fromTenantId: dup.id,
        toTenantId: tenantT.id,
        note: 'Cùng một người',
      })
      expect((await guest(rows[0].id)).tenantId).toBe(tenantT.id)
      expect((await db.select().from(customerLinkMap))[0].tenantId).toBe(tenantT.id)
      const [kept] = await db.select().from(tenants).where(eq(tenants.id, tenantT.id))
      expect(kept).toMatchObject({ phone: '+84909999999', email: 'kim@x.com', passportNumber: 'P111' })
      const [src] = await db.select().from(tenants).where(eq(tenants.id, dup.id))
      expect(src.archivedAt).not.toBeNull()
      expect(merge.moved.shortTermGuestIds).toEqual([rows[0].id])

      expect(await revertMerge(db, reviewer, merge.id)).toEqual({ returned: 1, leftInPlace: 0 })
      expect((await guest(rows[0].id)).tenantId).toBe(dup.id)
      expect((await db.select().from(customerLinkMap))[0].tenantId).toBe(dup.id)
      expect((await db.select().from(tenants).where(eq(tenants.id, dup.id)))[0].archivedAt).toBeNull()
      await expect(revertMerge(db, reviewer, merge.id)).rejects.toBeInstanceOf(ValidationError)
    })

    it('hoàn tác sau khi dòng đã đổi: không kéo lại dòng đó, đưa vào hàng chờ, phần còn lại vẫn trả', async () => {
      const rows = [
        ...(await stayWith(fa, [{ tenantId: dup.id }])).rows,
        ...(await stayWith(fa, [{ tenantId: dup.id, idNumber: 'Z9' }])).rows,
      ]
      const merge = await mergeCustomers(db, reviewer, { fromTenantId: dup.id, toTenantId: tenantT.id, note: 'Gộp' })
      const [later] = await db
        .insert(tenants)
        .values({ kind: 'unclassified', profileStatus: 'needs_info', homeFacilityId: fa, fullName: 'Người khác' })
        .returning()
      await db.update(shortTermGuests).set({ tenantId: later.id }).where(eq(shortTermGuests.id, rows[1].id))
      expect(await revertMerge(db, reviewer, merge.id)).toEqual({ returned: 1, leftInPlace: 1 })
      expect((await guest(rows[0].id)).tenantId).toBe(dup.id)
      expect((await guest(rows[1].id)).tenantId).toBe(later.id)
      const open = await db.select().from(customerReviewItems).where(eq(customerReviewItems.status, 'open'))
      expect(open.map((o) => [o.kind, o.sourceId])).toEqual([['map_mismatch', rows[1].id]])
    })

    it('hồ sơ có ví thì chuyển xử lý kỹ thuật, không đổi dữ liệu', async () => {
      await db.insert(tenantWalletEntries).values({
        tenantId: dup.id,
        facilityId: fa,
        amount: 100,
        kind: 'adjustment' as never,
        date: '2026-01-01',
        sourceKey: 'k-wallet',
      })
      await expect(
        mergeCustomers(db, reviewer, { fromTenantId: dup.id, toTenantId: tenantT.id, note: 'x' }),
      ).rejects.toThrow('chuyển xử lý kỹ thuật')
      expect((await db.select().from(tenants).where(eq(tenants.id, dup.id)))[0].archivedAt).toBeNull()
      expect(await db.select().from(customerMerges)).toHaveLength(0)
    })

    it('hồ sơ có tệp giấy tờ thì chuyển xử lý kỹ thuật', async () => {
      await db
        .insert(files)
        .values({ storageKey: 'd', contentType: 'image/png', ownerType: 'tenant_document', ownerId: dup.id })
      await expect(
        mergeCustomers(db, reviewer, { fromTenantId: dup.id, toTenantId: tenantT.id, note: 'x' }),
      ).rejects.toThrow('chuyển xử lý kỹ thuật')
      expect(await db.select().from(customerMerges)).toHaveLength(0)
    })

    it('hai hồ sơ cùng có mặt trong một lượt: không gộp; giấy tờ khác nhau: không gộp', async () => {
      const { stay } = await stayWith(fa, [{ tenantId: dup.id }])
      await db.insert(shortTermGuests).values({ stayId: stay.id, fullName: 'Kim 2', tenantId: tenantT.id })
      await expect(
        mergeCustomers(db, reviewer, { fromTenantId: dup.id, toTenantId: tenantT.id, note: 'x' }),
      ).rejects.toThrow('một lượt')
      const [diff] = await db
        .insert(tenants)
        .values({
          kind: 'foreign',
          profileStatus: 'needs_info',
          homeFacilityId: fa,
          fullName: 'K',
          passportNumber: 'P999',
        })
        .returning()
      await expect(
        mergeCustomers(db, reviewer, { fromTenantId: diff.id, toTenantId: tenantT.id, note: 'x' }),
      ).rejects.toThrow('khác nhau')
    })

    it('người ngoài phạm vi không gộp được; cặp trùng chọn gộp qua mục chờ giữ đúng hồ sơ', async () => {
      await expect(
        mergeCustomers(db, outsider, { fromTenantId: dup.id, toTenantId: tenantT.id, note: 'x' }),
      ).rejects.toBeInstanceOf(NotFoundError)
      const [it] = await db
        .insert(customerReviewItems)
        .values({ kind: 'possible_duplicate', tenantAId: tenantT.id, tenantBId: dup.id })
        .returning()
      await decideReview(db, reviewer, it.id, { decision: 'merged', intoTenantId: tenantT.id, note: 'Cùng người' })
      expect((await item(it.id)).decision).toBe('merged')
      expect((await db.select().from(tenants).where(eq(tenants.id, dup.id)))[0].archivedAt).not.toBeNull()
    })

    it('giữ riêng: ghi quyết định và lý do, không đổi hồ sơ', async () => {
      const [it] = await db
        .insert(customerReviewItems)
        .values({ kind: 'possible_duplicate', tenantAId: tenantT.id, tenantBId: dup.id })
        .returning()
      await expect(
        decideReview(db, reviewer, it.id, { decision: 'kept_separate', note: '   ' }),
      ).rejects.toBeInstanceOf(ValidationError)
      await decideReview(db, reviewer, it.id, { decision: 'kept_separate', note: 'Hai người cùng tên' })
      expect(await item(it.id)).toMatchObject({
        status: 'resolved',
        decision: 'kept_separate',
        decidedBy: reviewer.userId,
      })
      expect((await db.select().from(tenants).where(eq(tenants.id, dup.id)))[0].archivedAt).toBeNull()
    })
  })
  it('mục thiếu thông tin: không có quyết định tay, chỉ báo việc cần bổ sung và đúng người xử lý mới thấy', async () => {
    const [thin] = await db
      .insert(tenants)
      .values({ kind: 'unclassified', profileStatus: 'needs_info', homeFacilityId: fa, fullName: 'Mỏng' })
      .returning()
    await db.insert(customerReviewItems).values({
      kind: 'missing_info',
      tenantAId: thin.id,
      evidence: { source: 'contract_block', missing: ['kind', 'phone'] },
    })
    const [shown] = await listReviewItems(db, reviewer, { status: 'open' })
    expect(shown.kind).toBe('missing_info')
    expect(shown.actions).toEqual([])
    expect(shown.fix?.tenantId).toBe(thin.id)
    expect(shown.fix?.missing.length).toBe(2)
    expect(JSON.stringify(shown)).not.toContain('"phone"')
    expect(await listReviewItems(db, outsider, { status: 'open' })).toEqual([])
  })
})
