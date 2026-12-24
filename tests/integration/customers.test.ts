import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { customerReviewItems, facilities, shortTermGuests, shortTermStays, tenants } from '@/db'
import { createTenant } from '@/modules/tenants/server/tenants/service'
import {
  fillBlankCustomerFields,
  findDuplicateSuggestions,
  resolveCustomer,
  searchCustomers,
} from '@/modules/tenants/server/customers/service'
import { ForbiddenError, NotFoundError, type AccessContext, type Permission } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

function ctxOf(perms: Permission[], facilityIds: string[] = [], isAdmin = false): AccessContext {
  return {
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(perms),
    facilityIds: new Set(facilityIds),
    isAdmin,
  }
}

describe('hồ sơ khách dùng chung: cổng tenants', () => {
  let db: DB
  let fa: string
  let fb: string
  let admin: AccessContext
  let stayStaffA: AccessContext
  let stayStaffB: AccessContext
  let contractOnlyA: AccessContext
  let viewerA: AccessContext

  const resolve = (
    ctx: AccessContext,
    draft: Record<string, unknown>,
    facilityId: string | null = fa,
    purpose: 'stay' | 'contract' = 'stay',
    source?: { id: string; stayId: string },
  ) => db.transaction((tx) => resolveCustomer(tx, ctx, { purpose, facilityId, draft, source }))
  const linked = async (p: ReturnType<typeof resolve>) => {
    const r = await p
    if (r.status !== 'linked') throw new Error(`mong đợi đã nối, nhận ${r.status}`)
    return r
  }

  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'Cơ sở A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'Cơ sở B' }).returning())[0].id
    admin = ctxOf([], [], true)
    stayStaffA = ctxOf(['tenants'], [fa])
    stayStaffB = ctxOf(['tenants'], [fb])
    contractOnlyA = ctxOf(['contracts'], [fa])
    viewerA = ctxOf(['tenants_view'], [fa])
  })

  it('tạo hồ sơ tối thiểu từ lượt ở: cần bổ sung, phân loại theo dữ liệu thực biết', async () => {
    const foreign = await linked(
      resolve(stayStaffA, { fullName: 'Kim Min Jun', nationality: 'Korea', idType: 'passport', idNumber: 'ab 123' }),
    )
    expect(foreign).toMatchObject({ status: 'linked', created: true, matchedBy: 'new' })
    const [row] = await db.select().from(tenants).where(eq(tenants.id, foreign.tenantId))
    expect(row).toMatchObject({
      kind: 'foreign',
      profileStatus: 'needs_info',
      passportNumber: 'AB123',
      createdVia: 'stay',
      homeFacilityId: fa,
    })

    const unknown = await linked(resolve(stayStaffA, { fullName: 'Chưa rõ' }))
    const [u] = await db.select().from(tenants).where(eq(tenants.id, unknown.tenantId))
    expect(u).toMatchObject({ kind: 'unclassified', profileStatus: 'needs_info', phone: null })
  })

  it('cùng giấy tờ, họ tên và quốc tịch nhất quán thì dùng lại hồ sơ, không tạo thêm', async () => {
    const first = await linked(
      resolve(stayStaffA, { fullName: 'Kim Min Jun', nationality: 'Korea', idType: 'passport', idNumber: 'AB123' }),
    )
    const again = await linked(
      resolve(stayStaffA, { fullName: 'JUN MIN KIM', nationality: 'korea', idType: 'passport', idNumber: 'ab 123' }),
    )
    expect(again).toMatchObject({ tenantId: first.tenantId, created: false, matchedBy: 'strong_id' })
    expect(await db.select().from(tenants)).toHaveLength(1)
  })

  it('hộ chiếu thiếu quốc tịch ở một bên: chưa đủ căn cứ, chuyển đối chiếu thay vì nối', async () => {
    await linked(
      resolve(stayStaffA, { fullName: 'Kim Min Jun', nationality: 'Korea', idType: 'passport', idNumber: 'AB123' }),
    )
    const r = await resolve(stayStaffA, { fullName: 'Kim Min Jun', idType: 'passport', idNumber: 'AB123' })
    expect(r.status).toBe('pending')
    expect(await db.select().from(tenants)).toHaveLength(1)
    // CCCD không cần quốc tịch
    const vn = await linked(resolve(stayStaffA, { fullName: 'Nguyễn A', idType: 'cccd', idNumber: '012345678901' }))
    const vn2 = await linked(resolve(stayStaffA, { fullName: 'Nguyen A', idType: 'cccd', idNumber: '012345678901' }))
    expect(vn2).toMatchObject({ tenantId: vn.tenantId, matchedBy: 'strong_id' })
  })

  it('cùng giấy tờ nhưng khác họ tên: không nối, không tạo hồ sơ thứ hai, chỉ có mục đối chiếu', async () => {
    const first = await linked(
      resolve(stayStaffA, { fullName: 'Kim Min Jun', nationality: 'Korea', idType: 'passport', idNumber: 'AB123' }),
    )
    const other = await resolve(stayStaffA, {
      fullName: 'Lee Soo Ah',
      nationality: 'Korea',
      idType: 'passport',
      idNumber: 'AB123',
    })
    expect(other.status).toBe('pending')
    expect(await db.select().from(tenants)).toHaveLength(1)
    const reviews = await db.select().from(customerReviewItems)
    expect(reviews).toHaveLength(1)
    expect(reviews[0]).toMatchObject({
      kind: 'id_conflict',
      status: 'open',
      tenantAId: first.tenantId,
      tenantBId: null,
    })
    // hỏi lại không tạo mục chờ thứ hai
    await resolve(stayStaffA, { fullName: 'Lee Soo Ah', nationality: 'Korea', idType: 'passport', idNumber: 'AB123' })
    expect(await db.select().from(customerReviewItems)).toHaveLength(1)
  })

  it('hai lần tạo cùng giấy tờ chạy song song chỉ ra một hồ sơ', async () => {
    const draft = { fullName: 'Anna Berg', nationality: 'Sweden', idType: 'passport', idNumber: 'SE777' }
    const [r1, r2] = await Promise.all([linked(resolve(stayStaffA, draft)), linked(resolve(stayStaffA, draft))])
    expect(r1.tenantId).toBe(r2.tenantId)
    expect([r1.created, r2.created].filter(Boolean)).toHaveLength(1)
    expect(await db.select().from(tenants)).toHaveLength(1)
  })

  it('hai người dùng chung số điện thoại không bị gộp, chỉ gợi ý trùng', async () => {
    const a = await linked(resolve(stayStaffA, { fullName: 'Mẹ', phone: '0901234567' }))
    const b = await linked(resolve(stayStaffA, { fullName: 'Con', phone: '0901234567' }))
    expect(a.tenantId).not.toBe(b.tenantId)
    const suggestions = await findDuplicateSuggestions(db, stayStaffA, a.tenantId, { purpose: 'stay', facilityId: fa })
    expect(suggestions).toEqual([expect.objectContaining({ id: b.tenantId, reasons: ['phone'] })])
  })

  it('người chỉ có quyền Hợp đồng hoặc chỉ xem không tạo hồ sơ; không chọn khách ngoài phạm vi', async () => {
    await expect(resolve(contractOnlyA, { fullName: 'X' }, fa, 'contract')).rejects.toBeInstanceOf(ForbiddenError)
    await expect(resolve(viewerA, { fullName: 'X' }, fa, 'stay')).rejects.toBeInstanceOf(ForbiddenError)
    const created = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fa,
      fullName: 'Khách A',
      phone: '+14155550100',
      passportNumber: 'US1',
    })
    await expect(
      db.transaction((tx) => resolveCustomer(tx, stayStaffB, { purpose: 'stay', facilityId: fb, pickId: created.id })),
    ).rejects.toBeInstanceOf(NotFoundError)
    const picked = await db.transaction((tx) =>
      resolveCustomer(tx, stayStaffA, { purpose: 'stay', facilityId: fa, pickId: created.id }),
    )
    expect(picked).toMatchObject({ status: 'linked', tenantId: created.id, created: false, matchedBy: 'pick' })
  })

  it('bộ chọn chỉ trả trường tối thiểu, che số giấy tờ với người chỉ có quyền xem', async () => {
    const created = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fa,
      fullName: 'Khách A',
      phone: '+14155550100',
      passportNumber: 'US1234567',
    })
    const found = await searchCustomers(db, viewerA, { q: 'khach a', purpose: 'stay', facilityId: fa })
    expect(found).toEqual([expect.objectContaining({ id: created.id, document: '•••••4567', status: 'complete' })])
    expect(Object.keys(found[0]).sort()).toEqual(['displayName', 'document', 'id', 'kind', 'nationality', 'status'])
    expect(await searchCustomers(db, stayStaffB, { q: 'khach a', purpose: 'stay', facilityId: fb })).toEqual([])
  })

  it('giấy tờ trùng hồ sơ ngoài phạm vi: chỉ vào hàng chờ, phản hồi không lộ gì, không tạo hồ sơ mới', async () => {
    const existing = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fa,
      fullName: 'Khách A',
      phone: '+14155550100',
      passportNumber: 'US9',
      nationality: 'USA',
    })
    const [stay] = await db
      .insert(shortTermStays)
      .values({ facilityId: fb, createdBy: crypto.randomUUID() })
      .returning()
    const [guest] = await db.insert(shortTermGuests).values({ stayId: stay.id, fullName: 'Khach A' }).returning()
    const r = await resolve(
      stayStaffB,
      { fullName: 'Khach A', nationality: 'USA', idType: 'passport', idNumber: 'US9' },
      fb,
      'stay',
      { id: guest.id, stayId: stay.id },
    )
    expect(r.status).toBe('pending')
    expect(Object.keys(r).sort()).toEqual(['message', 'reviewItemId', 'status'])
    expect(JSON.stringify(r)).not.toContain(existing.id)
    expect(await db.select().from(tenants)).toHaveLength(1)
    const [item] = await db.select().from(customerReviewItems)
    expect(item).toMatchObject({
      kind: 'out_of_scope',
      tenantAId: existing.id,
      sourceTable: 'short_term_guests',
      sourceId: guest.id,
      stayId: stay.id,
    })
    // hỏi lại: vẫn một mục chờ
    await resolve(
      stayStaffB,
      { fullName: 'Khach A', nationality: 'USA', idType: 'passport', idNumber: 'US9' },
      fb,
      'stay',
      {
        id: guest.id,
        stayId: stay.id,
      },
    )
    expect(await db.select().from(customerReviewItems)).toHaveLength(1)
  })

  it('đã có lần tham gia xác nhận ở cơ sở B thì lần sau nối được trực tiếp', async () => {
    const existing = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fa,
      fullName: 'Khách A',
      phone: '+14155550100',
      passportNumber: 'US9',
      nationality: 'USA',
    })
    const [stay] = await db
      .insert(shortTermStays)
      .values({ facilityId: fb, createdBy: crypto.randomUUID() })
      .returning()
    await db.insert(shortTermGuests).values({ stayId: stay.id, fullName: 'Khách A', tenantId: existing.id })
    const r = await linked(
      resolve(stayStaffB, { fullName: 'Khach A', nationality: 'USA', idType: 'passport', idNumber: 'US9' }, fb),
    )
    expect(r).toMatchObject({ tenantId: existing.id, matchedBy: 'strong_id', created: false })
  })

  it('lượt chưa có toà chỉ người xem tất cả cơ sở xử lý được; toà đã đóng chỉ người xem tất cả thấy hồ sơ', async () => {
    await expect(resolve(stayStaffA, { fullName: 'X' }, null)).rejects.toBeInstanceOf(ForbiddenError)
    await expect(resolve(admin, { fullName: 'X' }, null)).resolves.toMatchObject({ status: 'linked' })
    const created = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fa,
      fullName: 'Khách Cũ',
      phone: '+14155550101',
      passportNumber: 'OLD1',
    })
    await db.update(facilities).set({ isActive: false }).where(eq(facilities.id, fa))
    expect(await searchCustomers(db, stayStaffA, { q: 'khach cu', purpose: 'stay', facilityId: fa })).toEqual([])
    await expect(
      db.transaction((tx) => resolveCustomer(tx, stayStaffA, { purpose: 'stay', facilityId: fa, pickId: created.id })),
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(await searchCustomers(db, admin, { q: 'khach cu', purpose: 'stay' })).toHaveLength(1)
  })

  it('hồ sơ hiện với cơ sở có lần tham gia, không chỉ cơ sở nhà', async () => {
    const created = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fa,
      fullName: 'Khách A',
      phone: '+14155550100',
      passportNumber: 'US1',
    })
    expect(await searchCustomers(db, stayStaffB, { q: 'khach a', purpose: 'stay', facilityId: fb })).toEqual([])
    const [stay] = await db
      .insert(shortTermStays)
      .values({ facilityId: fb, createdBy: crypto.randomUUID() })
      .returning()
    await db.insert(shortTermGuests).values({ stayId: stay.id, fullName: 'Khách A', tenantId: created.id })
    expect(await searchCustomers(db, stayStaffB, { q: 'khach a', purpose: 'stay', facilityId: fb })).toHaveLength(1)
  })

  it('điền vào ô còn trống, không ghi đè ô đã có; đủ để ký thì thành hồ sơ đủ', async () => {
    const r = await linked(
      resolve(stayStaffA, { fullName: 'Kim', nationality: 'Korea', idType: 'passport', idNumber: 'KR1' }),
    )
    const filled = await db.transaction((tx) =>
      fillBlankCustomerFields(
        tx,
        stayStaffA,
        r.tenantId,
        { nationality: 'Japan', phone: '0901234567' },
        { purpose: 'stay' },
      ),
    )
    expect(filled).toEqual(['phone'])
    const [row] = await db.select().from(tenants).where(eq(tenants.id, r.tenantId))
    expect(row).toMatchObject({ nationality: 'Korea', phone: '+84901234567', profileStatus: 'complete' })
  })

  it('điền ô trống đọc lại hồ sơ lúc ghi: hai lần liên tiếp một ô chỉ ghi lần đầu; người ngoài phạm vi bị từ chối', async () => {
    const r = await linked(
      resolve(stayStaffA, { fullName: 'Kim', nationality: 'Korea', idType: 'passport', idNumber: 'KR2' }),
    )
    const fill = (ctx: AccessContext, phone: string, facilityId: string) =>
      db.transaction((tx) => fillBlankCustomerFields(tx, ctx, r.tenantId, { phone }, { purpose: 'stay', facilityId }))
    expect(await fill(stayStaffA, '0901111111', fa)).toEqual(['phone'])
    expect(await fill(stayStaffA, '0902222222', fa)).toEqual([])
    const [row] = await db.select().from(tenants).where(eq(tenants.id, r.tenantId))
    expect(row.phone).toBe('+84901111111')
    await expect(fill(stayStaffB, '0903333333', fb)).rejects.toBeInstanceOf(NotFoundError)
  })

  it('gợi ý trùng cần quyền đúng mục đích', async () => {
    const a = await linked(resolve(stayStaffA, { fullName: 'Mẹ', phone: '0901234567' }))
    await expect(
      findDuplicateSuggestions(db, ctxOf(['invoices'], [fa]), a.tenantId, { purpose: 'stay', facilityId: fa }),
    ).rejects.toBeInstanceOf(ForbiddenError)
  })
})
