import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { appSettings, customerReviewItems, facilities, rooms, shortTermGuests, shortTermStays, tenants } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  createShortTermStay,
  getShortTermStayDetail,
  removeShortTermGuest,
  updateShortTermStayDates,
  upsertShortTermGuest,
} from '@/modules/short-term/server/stays/service'
import { createTenant, deleteTenants } from '@/modules/tenants/server/tenants/service'
import { SHARED_CUSTOMERS_KEY } from '@/modules/tenants/domain/shared-customers'
import { createTestDb } from '../helpers/db'

const staff = (facilityId: string): AccessContext => ({
  userId: '00000000-0000-0000-0000-000000000002',
  email: 'st@siris.vn',
  fullName: 'Lễ tân',
  permissions: new Set(['short_term_guests', 'short_term_guests_delete']),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})
const admin: AccessContext = {
  userId: '00000000-0000-0000-0000-000000000001',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('lượt ở ngắn hạn ghi kép về hồ sơ khách chung', () => {
  let db: DB
  let f1: string
  let f2: string
  let r1: string

  const guest = (over: Record<string, unknown> = {}) => ({
    fullName: 'Kim Min Jun',
    nationality: 'Korea',
    idType: 'passport',
    idNumber: 'AB123',
    phone: '',
    ...over,
  })
  const enable = (value: unknown) => db.insert(appSettings).values({ key: SHARED_CUSTOMERS_KEY, value })

  beforeEach(async () => {
    db = await createTestDb()
    f1 = (await db.insert(facilities).values({ code: 'F1', name: 'Cơ sở 1' }).returning())[0].id
    f2 = (await db.insert(facilities).values({ code: 'F2', name: 'Cơ sở 2' }).returning())[0].id
    r1 = (await db.insert(rooms).values({ facilityId: f1, code: '101' }).returning())[0].id
  })

  it('khi cờ tắt: giữ cách cũ, dòng người ở không nối hồ sơ nào', async () => {
    const stay = await createShortTermStay(db, staff(f1), { facilityId: f1, roomId: r1, guests: [guest()] })
    expect(stay.guests[0].tenantId).toBeNull()
    expect(await db.select().from(tenants)).toHaveLength(0)
  })

  it('khi cờ bật cho cơ sở: mỗi người nối một hồ sơ, người quay lại dùng lại hồ sơ cũ, cột cũ vẫn được ghi', async () => {
    await enable([f1])
    const first = await createShortTermStay(db, staff(f1), {
      facilityId: f1,
      roomId: r1,
      guests: [guest(), { fullName: 'Người đi cùng' }],
    })
    expect(first.guests.every((g) => g.tenantId)).toBe(true)
    expect(first.guests[0]).toMatchObject({ fullName: 'Kim Min Jun', idNumber: 'AB123' })
    const again = await createShortTermStay(db, staff(f1), {
      facilityId: f1,
      guests: [guest({ fullName: 'KIM MIN JUN' })],
    })
    expect(again.guests[0].tenantId).toBe(first.guests[0].tenantId)
    expect(await db.select().from(tenants)).toHaveLength(2)
  })

  it('cờ chỉ bật cho cơ sở khác thì cơ sở này vẫn theo cách cũ; cờ "all" bật mọi cơ sở', async () => {
    await enable([f2])
    const off = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
    expect(off.guests[0].tenantId).toBeNull()
    await db.update(appSettings).set({ value: 'all' }).where(eq(appSettings.key, SHARED_CUSTOMERS_KEY))
    const on = await createShortTermStay(db, staff(f1), {
      facilityId: f1,
      guests: [guest({ idNumber: 'ZZ9', fullName: 'B' })],
    })
    expect(on.guests[0].tenantId).not.toBeNull()
  })

  it('chọn khách có sẵn bằng mã khách và điền vào ô còn trống', async () => {
    await enable('all')
    const first = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
    const tenantId = first.guests[0].tenantId!
    const second = await createShortTermStay(db, staff(f1), {
      facilityId: f1,
      guests: [{ tenantId, fullName: 'Kim Min Jun', phone: '0901234567' }],
    })
    expect(second.guests[0].tenantId).toBe(tenantId)
    const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId))
    expect(t.phone).toBe('+84901234567')
  })

  it('một người không vào một lượt hai lần', async () => {
    await enable('all')
    await expect(
      createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest(), guest({ fullName: 'Kim Min Jun' })] }),
    ).rejects.toBeInstanceOf(ValidationError)
  })

  it('thêm người vào lượt có sẵn được nối hồ sơ; gỡ người khỏi lượt không xoá hồ sơ', async () => {
    await enable('all')
    const stay = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
    const added = await upsertShortTermGuest(db, staff(f1), {
      stayId: stay.id,
      fullName: 'Lee Soo Ah',
      nationality: 'Korea',
      idType: 'passport',
      idNumber: 'LS1',
    })
    expect(added.tenantId).not.toBeNull()
    await removeShortTermGuest(db, staff(f1), { stayId: stay.id, guestId: added.id })
    expect(await db.select().from(shortTermGuests).where(eq(shortTermGuests.stayId, stay.id))).toHaveLength(1)
    expect(await db.select().from(tenants).where(eq(tenants.id, added.tenantId!))).toHaveLength(1)
  })

  it('chi tiết lượt đọc theo hồ sơ khi đã nối, trả kèm mã khách và tình trạng hồ sơ', async () => {
    await enable('all')
    const stay = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
    await db.update(tenants).set({ nationality: 'South Korea' }).where(eq(tenants.id, stay.guests[0].tenantId!))
    const detail = await getShortTermStayDetail(db, staff(f1), stay.id)
    expect(detail.guests[0]).toMatchObject({
      tenantId: stay.guests[0].tenantId,
      profileStatus: 'needs_info',
      nationality: 'South Korea',
    })
  })

  it('khách còn lượt ở không xoá được khỏi danh bạ', async () => {
    await enable('all')
    const stay = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
    await expect(deleteTenants(db, admin, [stay.guests[0].tenantId!])).rejects.toBeInstanceOf(ValidationError)
  })

  describe('P04 · khách ngoài phạm vi, người chính, toàn vẹn', () => {
    const existingA = () =>
      createTenant(db, admin, {
        kind: 'foreign',
        homeFacilityId: f1,
        fullName: 'Kim Min Jun',
        phone: '+14155550100',
        passportNumber: 'AB123',
        nationality: 'Korea',
      })

    it('nhân viên B nhập giấy tờ của khách A: lưu dữ liệu B cung cấp, chưa gắn mã, chờ xác minh, không lộ gì', async () => {
      const a = await existingA()
      await enable('all')
      const stay = await createShortTermStay(db, staff(f2), {
        facilityId: f2,
        guests: [guest({ phone: '0909999999' })],
      })
      expect(stay.verificationMessage).toBe('Đã ghi nhận thông tin, chờ xác minh')
      expect(JSON.stringify(stay)).not.toContain(a.id)
      expect(stay.guests[0]).toMatchObject({
        tenantId: null,
        linkState: 'pending',
        fullName: 'Kim Min Jun',
        idNumber: 'AB123',
        phone: '0909999999',
      })
      expect(await db.select().from(tenants)).toHaveLength(1)
      const [item] = await db.select().from(customerReviewItems)
      expect(item).toMatchObject({ kind: 'out_of_scope', sourceId: stay.guests[0].id, stayId: stay.id })
      const detail = await getShortTermStayDetail(db, staff(f2), stay.id)
      expect(detail.guests[0]).toMatchObject({ tenantId: null, linkState: 'pending', profileStatus: null })
    })

    it('số điện thoại sai định dạng không chặn và được giữ nguyên ở dòng người ở', async () => {
      await enable('all')
      const stay = await createShortTermStay(db, staff(f1), {
        facilityId: f1,
        guests: [guest({ phone: 'gọi số bàn' })],
      })
      expect(stay.guests[0].phone).toBe('gọi số bàn')
      const [t] = await db.select().from(tenants).where(eq(tenants.id, stay.guests[0].tenantId!))
      expect(t.phone).toBeNull()
    })

    it('chọn một mã hai lần trong lượt báo đúng dòng và huỷ trọn bộ thay đổi', async () => {
      await enable('all')
      const first = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
      const tenantId = first.guests[0].tenantId!
      const before = (await db.select().from(shortTermStays)).length
      const err = await createShortTermStay(db, staff(f1), {
        facilityId: f1,
        guests: [
          { tenantId, fullName: 'Kim Min Jun' },
          { tenantId, fullName: 'Kim Min Jun' },
        ],
      }).catch((e) => e)
      expect(err).toBeInstanceOf(ValidationError)
      expect(Object.keys(err.fieldErrors ?? {})[0]).toMatch(/guests\.1/)
      expect((await db.select().from(shortTermStays)).length).toBe(before)
    })

    it('lỗi giữa chừng (mã khách không tồn tại ở người thứ hai) huỷ cả lượt và hồ sơ vừa tạo', async () => {
      await enable('all')
      await expect(
        createShortTermStay(db, staff(f1), {
          facilityId: f1,
          guests: [guest(), { tenantId: crypto.randomUUID(), fullName: 'Ma' }],
        }),
      ).rejects.toThrow()
      expect(await db.select().from(shortTermStays)).toHaveLength(0)
      expect(await db.select().from(tenants)).toHaveLength(0)
    })

    it('luôn đúng một người chính khi đổi người chính; không bỏ người chính duy nhất', async () => {
      await enable('all')
      const stay = await createShortTermStay(db, staff(f1), {
        facilityId: f1,
        guests: [guest(), { fullName: 'Người đi cùng' }],
      })
      const [main, other] = stay.guests
      await expect(
        upsertShortTermGuest(db, staff(f1), {
          stayId: stay.id,
          id: main.id,
          fullName: main.fullName,
          isPrimary: false,
        }),
      ).rejects.toBeInstanceOf(ValidationError)
      await upsertShortTermGuest(db, staff(f1), {
        stayId: stay.id,
        id: other.id,
        fullName: other.fullName,
        isPrimary: true,
      })
      const rows = await db.select().from(shortTermGuests).where(eq(shortTermGuests.stayId, stay.id))
      expect(rows.filter((r) => r.isPrimary).map((r) => r.id)).toEqual([other.id])
    })

    it('gỡ người chính chuyển vai cho người còn lại; gỡ người chờ xác minh đóng mục chờ; hồ sơ khách còn nguyên', async () => {
      await existingA()
      await enable('all')
      const stay = await createShortTermStay(db, staff(f2), {
        facilityId: f2,
        guests: [guest(), { fullName: 'Đi cùng', idNumber: 'ZZ1', nationality: 'Laos' }],
      })
      const [pendingRow, ok] = stay.guests
      expect(pendingRow.linkState).toBe('pending')
      await removeShortTermGuest(db, staff(f2), { stayId: stay.id, guestId: pendingRow.id })
      const rows = await db.select().from(shortTermGuests).where(eq(shortTermGuests.stayId, stay.id))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ id: ok.id, isPrimary: true })
      const [item] = await db.select().from(customerReviewItems)
      expect(item.status).toBe('resolved')
      expect(await db.select().from(tenants).where(eq(tenants.id, ok.tenantId!))).toHaveLength(1)
    })

    it('không gỡ được dòng đang có dòng trùng phụ thuộc', async () => {
      await enable('all')
      const stay = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest(), { fullName: 'B' }] })
      const [main, other] = stay.guests
      await db
        .update(shortTermGuests)
        .set({ linkState: 'duplicate_confirmed', duplicateOfGuestId: main.id, tenantId: null })
        .where(eq(shortTermGuests.id, other.id))
      await expect(removeShortTermGuest(db, staff(f1), { stayId: stay.id, guestId: main.id })).rejects.toBeInstanceOf(
        ValidationError,
      )
    })

    it('sửa ngày lưu trú không ghi đè dòng người ở đã nối', async () => {
      await enable('all')
      const stay = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
      const before = (await db.select().from(shortTermGuests).where(eq(shortTermGuests.stayId, stay.id)))[0]
      await updateShortTermStayDates(db, staff(f1), {
        stayId: stay.id,
        checkInDate: '2026-12-01',
        checkOutDate: '2026-12-05',
      })
      const after = (await db.select().from(shortTermGuests).where(eq(shortTermGuests.id, before.id)))[0]
      expect(after).toEqual(before)
    })

    it('sau khi nối, người xem không có quyền khách thuê chỉ thấy tên, quốc tịch; không thấy điện thoại, email của hồ sơ', async () => {
      await enable('all')
      const stay = await createShortTermStay(db, staff(f1), { facilityId: f1, guests: [guest()] })
      await db
        .update(tenants)
        .set({ phone: '+14155550100', email: 'a@x.com', nationality: 'South Korea' })
        .where(eq(tenants.id, stay.guests[0].tenantId!))
      const detail = await getShortTermStayDetail(db, staff(f1), stay.id)
      expect(detail.guests[0]).toMatchObject({ nationality: 'South Korea', phone: '', email: '' })
      const full = await getShortTermStayDetail(db, admin, stay.id)
      expect(full.guests[0]).toMatchObject({ phone: '+14155550100', email: 'a@x.com' })
    })
  })
})
