import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, files, housekeepingTasks, leases, rooms, shortTermGuests, shortTermStays, tenants } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  cancelShortTermStay,
  changeShortTermStayRoom,
  checkoutShortTermStay,
  createShortTermStay,
  getShortTermStayDetail,
  updateShortTermStayDates,
  upsertShortTermGuest,
} from '@/modules/short-term/server/stays/service'
import { createTestDb } from '../helpers/db'

const adminCtx: AccessContext = {
  userId: '00000000-0000-0000-0000-000000000001',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

const guestStaffCtx = (facilityId: string): AccessContext => ({
  userId: '00000000-0000-0000-0000-000000000002',
  email: 'st@siris.vn',
  fullName: 'Lễ tân',
  permissions: new Set(['short_term_guests']),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})

const hkOnlyCtx = (facilityId: string): AccessContext => ({
  userId: '00000000-0000-0000-0000-000000000003',
  email: 'hk@siris.vn',
  fullName: 'Buồng phòng',
  permissions: new Set(['housekeeping']),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})

describe('short-term stays integration', () => {
  let db: DB
  let f1: string
  let f2: string
  let r1: string
  let r2: string

  beforeEach(async () => {
    db = await createTestDb()
    const [fac1] = await db.insert(facilities).values({ code: 'F1', name: 'Cơ sở 1' }).returning()
    const [fac2] = await db.insert(facilities).values({ code: 'F2', name: 'Cơ sở 2' }).returning()
    f1 = fac1.id
    f2 = fac2.id
    const [rm1] = await db.insert(rooms).values({ facilityId: f1, code: '101' }).returning()
    const [rm2] = await db.insert(rooms).values({ facilityId: f1, code: '102' }).returning()
    r1 = rm1.id
    r2 = rm2.id
  })

  it('tạo lượt ở chỉ với trường tối thiểu, sinh lịch dọn 4 ngày và không chặn phòng đang có lease active', async () => {
    const [t] = await db
      .insert(tenants)
      .values({ kind: 'vietnamese', fullName: 'Khách dài hạn', phone: '0909999999', idNumber: '079099000111' })
      .returning()
    await db.insert(leases).values({
      code: 'HD-101',
      roomId: r1,
      tenantId: t.id,
      startDate: '2026-11-01',
      endDate: '2027-05-01',
      monthlyRent: 5000000,
      depositAmount: 5000000,
      status: 'active',
    })

    const stay = await createShortTermStay(db, guestStaffCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
      guests: [{ fullName: 'Nguyen Van A' }],
    })

    const tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks.map((x) => x.scheduledDate).sort()).toEqual(['2026-11-05', '2026-11-09'])
  })

  it('lưu nhiều khách cùng lượt ở; tick Visa-free tự ép visaExpiry = null', async () => {
    const stay = await createShortTermStay(db, guestStaffCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-06',
      guests: [
        { fullName: 'Guest 1', isVisaFree: true, visaExpiry: '2026-12-31' },
        { fullName: 'Guest 2', isVisaFree: false, visaExpiry: '2026-12-15', idNumber: 'P999' },
      ],
    })

    const detail = await getShortTermStayDetail(db, adminCtx, stay.id)
    expect(detail.guests).toHaveLength(2)
    const g1 = detail.guests.find((g) => g.fullName === 'Guest 1')!
    const g2 = detail.guests.find((g) => g.fullName === 'Guest 2')!
    expect(g1.isVisaFree).toBe(true)
    expect(g1.visaExpiry).toBeNull()
    expect(g2.visaExpiry).toBe('2026-12-15')

    await upsertShortTermGuest(db, guestStaffCtx(f1), {
      id: g2.id,
      stayId: stay.id,
      fullName: 'Guest 2',
      isVisaFree: true,
      visaExpiry: '2026-12-15',
    })
    const [updatedG2] = await db.select().from(shortTermGuests).where(eq(shortTermGuests.id, g2.id))
    expect(updatedG2.visaExpiry).toBeNull()
  })

  it('gia hạn từ 4 đêm lên 7 đêm sinh thêm lượt D+4; gia hạn tiếp cộng +4 từ lượt gần nhất', async () => {
    const stay = await createShortTermStay(db, guestStaffCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-05',
      guests: [{ fullName: 'A' }],
    })
    let tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks).toHaveLength(0)

    await updateShortTermStayDates(db, guestStaffCtx(f1), {
      stayId: stay.id,
      checkOutDate: '2026-11-08',
    })
    tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks.map((t) => t.scheduledDate)).toEqual(['2026-11-05'])

    await updateShortTermStayDates(db, guestStaffCtx(f1), {
      stayId: stay.id,
      checkOutDate: '2026-11-12',
    })
    tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks.map((t) => t.scheduledDate).sort()).toEqual(['2026-11-05', '2026-11-09'])
  })

  it('rút ngắn ngày ở / check-out sớm / huỷ chỉ xoá lượt auto pending tương lai, giữ nguyên lượt done và manual', async () => {
    const stay = await createShortTermStay(db, guestStaffCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-15',
      guests: [{ fullName: 'B' }],
    })
    const autoTasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    const first = autoTasks.find((t) => t.scheduledDate === '2026-11-05')!
    await db.update(housekeepingTasks).set({ status: 'done' }).where(eq(housekeepingTasks.id, first.id))
    await db.insert(housekeepingTasks).values({
      facilityId: f1,
      roomId: r1,
      stayId: stay.id,
      scheduledDate: '2026-11-12',
      source: 'manual',
      status: 'pending',
    })

    await checkoutShortTermStay(db, guestStaffCtx(f1), { stayId: stay.id, effectiveDate: '2026-11-09' })
    const remaining = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(remaining.map((t) => `${t.source}:${t.scheduledDate}`).sort()).toEqual([
      'auto:2026-11-05',
      'manual:2026-11-12',
    ])

    await cancelShortTermStay(db, guestStaffCtx(f1), { stayId: stay.id })
    const [st] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, stay.id))
    expect(st.status).toBe('cancelled')
  })

  it('đổi phòng hỗ trợ tuỳ chọn chuyển lịch pending cũ hoặc giữ lại để cảnh báo', async () => {
    const stay = await createShortTermStay(db, guestStaffCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
      guests: [{ fullName: 'C' }],
    })

    await changeShortTermStayRoom(db, guestStaffCtx(f1), {
      stayId: stay.id,
      newRoomId: r2,
      pendingTaskAction: 'keep',
    })
    let tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks.every((t) => t.roomId === r1)).toBe(true)

    await changeShortTermStayRoom(db, guestStaffCtx(f1), {
      stayId: stay.id,
      newRoomId: r2,
      pendingTaskAction: 'move',
    })
    tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks.every((t) => t.roomId === r2)).toBe(true)
  })

  it('kiểm quyền: ngoài cơ sở nhận NotFoundError; chỉ có housekeeping nhận ForbiddenError', async () => {
    const stay = await createShortTermStay(db, adminCtx, {
      facilityId: f2,
      roomId: (await db.insert(rooms).values({ facilityId: f2, code: '201' }).returning())[0].id,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-05',
      guests: [{ fullName: 'D' }],
    })

    await expect(getShortTermStayDetail(db, guestStaffCtx(f1), stay.id)).rejects.toThrow(NotFoundError)
    await expect(
      createShortTermStay(db, hkOnlyCtx(f1), {
        facilityId: f1,
        roomId: r1,
        checkInDate: '2026-11-01',
        checkOutDate: '2026-11-05',
        guests: [{ fullName: 'E' }],
      }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('chặn ngày không tồn tại, trả NotFoundError khi id không phải UUID và ẩn tệp chưa xác nhận', async () => {
    await expect(getShortTermStayDetail(db, adminCtx, 'not-a-uuid')).rejects.toThrow(NotFoundError)

    await expect(
      createShortTermStay(db, guestStaffCtx(f1), {
        facilityId: f1,
        roomId: r1,
        checkInDate: '2026-02-31',
        checkOutDate: '2026-03-05',
        guests: [{ fullName: 'F' }],
      }),
    ).rejects.toThrow(ValidationError)

    const stay = await createShortTermStay(db, guestStaffCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-05',
      guests: [{ fullName: 'G' }],
    })
    const guestId = stay.guests[0].id
    await db.insert(files).values([
      {
        storageKey: 'k1',
        contentType: 'image/png',
        ownerType: 'short_term_guest_document',
        ownerId: guestId,
        facilityId: f1,
        confirmedAt: null,
      },
      {
        storageKey: 'k2',
        contentType: 'image/png',
        ownerType: 'short_term_guest_document',
        ownerId: guestId,
        facilityId: f1,
        confirmedAt: new Date(),
      },
    ])

    const detail = await getShortTermStayDetail(db, adminCtx, stay.id)
    expect(detail.guests[0].files).toHaveLength(1)
  })
})
