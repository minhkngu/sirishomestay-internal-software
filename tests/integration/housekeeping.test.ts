import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, housekeepingTasks, rooms, tenants, userFacilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { createShortTermStay, updateShortTermStayDates } from '@/modules/short-term/server/stays/service'
import {
  createManualHousekeepingTask,
  deleteHousekeepingTask,
  generateAutoHousekeepingTasks,
  getTomorrowUnnotifiedCount,
  listActiveStaysForHousekeeping,
  listHousekeepingMonth,
  listTodayHousekeeping,
  listTomorrowHousekeeping,
  moveHousekeepingTask,
  updateHousekeepingTask,
} from '@/modules/short-term/server/housekeeping/service'
import { createTestDb } from '../helpers/db'

const guestOnlyCtx = (facilityId: string): AccessContext => ({
  userId: '00000000-0000-0000-0000-000000000010',
  email: 'guest@siris.vn',
  fullName: 'Lễ tân',
  permissions: new Set(['tenants']),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})

const hkOnlyCtx = (facilityId: string): AccessContext => ({
  userId: '00000000-0000-0000-0000-000000000011',
  email: 'hk@siris.vn',
  fullName: 'Buồng phòng',
  permissions: new Set(['housekeeping', 'housekeeping_delete']),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})

describe('housekeeping integration', () => {
  let db: DB
  let f1: string
  let r1: string
  let r2: string

  beforeEach(async () => {
    db = await createTestDb()
    const [fac1] = await db.insert(facilities).values({ code: 'F1', name: 'Cơ sở 1' }).returning()
    f1 = fac1.id
    const [rm1] = await db.insert(rooms).values({ facilityId: f1, code: '101' }).returning()
    const [rm2] = await db.insert(rooms).values({ facilityId: f1, code: '102' }).returning()
    r1 = rm1.id
    r2 = rm2.id
    const hkId = '00000000-0000-0000-0000-000000000011'
    await db.insert(userProfiles).values({ id: hkId, email: 'hk@siris.vn', fullName: 'Cô Lan' })
    await db.insert(userFacilities).values({ userId: hkId, facilityId: f1 })
    await db.insert(userPermissions).values({ userId: hkId, permission: 'housekeeping' })
  })

  it('tạo lịch dọn tự động 4 ngày và tạo bổ sung khi gia hạn bên phần dọn phòng', async () => {
    const stay = await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
      guests: [{ fullName: 'Auto Guest', idNumber: 'SECRET-ID' }],
    })

    const active = await listActiveStaysForHousekeeping(db, hkOnlyCtx(f1))
    expect(active).toHaveLength(1)
    expect('idNumber' in active[0]).toBe(false)

    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), { stayId: stay.id })
    let tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks.map((t) => t.scheduledDate).sort()).toEqual(['2026-11-05', '2026-11-09'])

    await updateShortTermStayDates(db, guestOnlyCtx(f1), { stayId: stay.id, checkOutDate: '2026-11-15' })
    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), { stayId: stay.id })
    tasks = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    expect(tasks.map((t) => t.scheduledDate).sort()).toEqual(['2026-11-05', '2026-11-09', '2026-11-13'])

    const directTasks = await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), {
      facilityId: f1,
      roomId: r2,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
    })
    expect(directTasks.map((t) => t.scheduledDate).sort()).toEqual(['2026-11-05', '2026-11-09'])
  })

  it('người chỉ có quyền housekeeping không nhận idNumber, visaExpiry, files và có canViewGuest = false', async () => {
    const stay = await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
      contactChannel: 'whatsapp',
      contactHandle: '+84901234567',
      guests: [{ fullName: 'Alice', idNumber: 'PASS-SECRET-999', visaExpiry: '2026-12-30' }],
    })
    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), { stayId: stay.id })

    const monthRes = await listHousekeepingMonth(db, hkOnlyCtx(f1), { month: '2026-11' })
    expect(monthRes.tasks.length).toBeGreaterThan(0)
    const first = monthRes.tasks[0]
    expect(first.guestName).toBe('Alice')
    expect(first.contactChannel).toBe('whatsapp')
    expect(first.contactHandle).toBe('+84901234567')
    expect(first.canViewGuest).toBe(false)
    expect('idNumber' in first).toBe(false)
    expect('visaExpiry' in first).toBe(false)

    const tomorrowRes = await listTomorrowHousekeeping(db, hkOnlyCtx(f1), { today: '2026-11-04' })
    expect(tomorrowRes.items).toHaveLength(1)
    expect(tomorrowRes.items[0].canViewGuest).toBe(false)
    expect('idNumber' in tomorrowRes.items[0]).toBe(false)
  })

  it('người chỉ có short_term_guests cập nhật guestNotified / declined / note được nhưng bị ForbiddenError khi done, kéo thả, tạo tự động hoặc xoá', async () => {
    const stay = await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-06',
      guests: [{ fullName: 'Bob' }],
    })
    await expect(generateAutoHousekeepingTasks(db, guestOnlyCtx(f1), { stayId: stay.id })).rejects.toThrow(
      ForbiddenError,
    )
    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), { stayId: stay.id })
    const [task] = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))

    const updated = await updateHousekeepingTask(db, guestOnlyCtx(f1), {
      taskId: task.id,
      guestNotified: true,
      status: 'declined',
      note: 'Khách báo không dọn',
    })
    expect(updated.status).toBe('declined')
    expect(updated.guestNotifiedAt).not.toBeNull()

    await expect(updateHousekeepingTask(db, guestOnlyCtx(f1), { taskId: task.id, status: 'done' })).rejects.toThrow(
      ForbiddenError,
    )
    await expect(
      moveHousekeepingTask(db, guestOnlyCtx(f1), { taskId: task.id, scheduledDate: '2026-11-06', sortOrder: 0 }),
    ).rejects.toThrow(ForbiddenError)
    await expect(deleteHousekeepingTask(db, guestOnlyCtx(f1), { taskId: task.id })).rejects.toThrow(ForbiddenError)
  })

  it('kéo thả cập nhật scheduledDate và sortOrder trong cùng ngày hoặc khác ngày', async () => {
    const stay = await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
      guests: [{ fullName: 'Carl' }],
    })
    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), { stayId: stay.id })
    const [task] = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))

    const moved = await moveHousekeepingTask(db, hkOnlyCtx(f1), {
      taskId: task.id,
      scheduledDate: '2026-11-06',
      sortOrder: 3,
    })
    expect(moved.scheduledDate).toBe('2026-11-06')
    expect(moved.sortOrder).toBe(3)
  })

  it('tạo lượt dọn thủ công tự gắn stayId nếu phòng đang checked_in, để null nếu phòng trống', async () => {
    const stay = await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
      guests: [{ fullName: 'Dan' }],
    })

    const t1 = await createManualHousekeepingTask(db, hkOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      scheduledDate: '2026-11-03',
    })
    expect(t1.stayId).toBe(stay.id)

    const t2 = await createManualHousekeepingTask(db, hkOnlyCtx(f1), {
      facilityId: f1,
      roomId: r2,
      scheduledDate: '2026-11-03',
    })
    expect(t2.stayId).toBeNull()
  })

  it('phát hiện và xoá nhanh lượt dọn cũ khi khách đổi phòng, đồng thời đếm đúng lượt ngày mai chưa báo', async () => {
    const stay1 = await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
      contactHandle: 'zalo-999',
      guests: [{ fullName: 'Eva' }],
    })
    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), { stayId: stay1.id })

    await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r2,
      checkInDate: '2026-11-02',
      checkOutDate: '2026-11-12',
      contactHandle: 'zalo-999',
      guests: [{ fullName: 'Eva' }],
    })

    const monthRes = await listHousekeepingMonth(db, hkOnlyCtx(f1), { month: '2026-11' })
    const staleTask = monthRes.tasks.find((t) => t.roomCode === '101')!
    expect(staleTask.staleRoomChangeWarning?.newRoomCode).toBe('102')

    const count = await getTomorrowUnnotifiedCount(db, guestOnlyCtx(f1), '2026-11-04')
    expect(count).toBe(1)

    await deleteHousekeepingTask(db, hkOnlyCtx(f1), { taskId: staleTask.id })
    const after = await listHousekeepingMonth(db, hkOnlyCtx(f1), { month: '2026-11' })
    expect(after.tasks.some((t) => t.id === staleTask.id)).toBe(false)
  })

  it('người chỉ có short_term_guests không được ghi đè lượt đã done; assignedTo không tồn tại báo ValidationError', async () => {
    const stay = await createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-06',
      guests: [{ fullName: 'Frank' }],
    })
    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), { stayId: stay.id })
    const [task] = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))
    await updateHousekeepingTask(db, hkOnlyCtx(f1), { taskId: task.id, status: 'done' })

    await expect(updateHousekeepingTask(db, guestOnlyCtx(f1), { taskId: task.id, status: 'declined' })).rejects.toThrow(
      ForbiddenError,
    )

    await expect(
      updateHousekeepingTask(db, hkOnlyCtx(f1), {
        taskId: task.id,
        assignedTo: '00000000-0000-0000-0000-999999999999',
      }),
    ).rejects.toThrow(ValidationError)
  })

  it('chọn được khách ngắn hạn độc lập (không có cơ sở/phòng/ngày) khi tạo lịch dọn tự động và thủ công', async () => {
    const guestProfile = await createShortTermStay(db, guestOnlyCtx(f1), {
      contactChannel: 'zalo',
      contactHandle: '0909888777',
      guests: [{ fullName: 'Khách Độc Lập', phone: '0909888777' }],
    })

    const list = await listActiveStaysForHousekeeping(db, hkOnlyCtx(f1))
    expect(list.some((s) => s.id === guestProfile.id && s.guestName === 'Khách Độc Lập')).toBe(true)

    await generateAutoHousekeepingTasks(db, hkOnlyCtx(f1), {
      stayId: guestProfile.id,
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-10',
    })

    const manual = await createManualHousekeepingTask(db, hkOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      stayId: guestProfile.id,
      scheduledDate: '2026-11-03',
    })
    expect(manual.stayId).toBe(guestProfile.id)
  })

  it('quyền Xem đọc được lịch dọn nhưng không ghi được', async () => {
    const viewer: AccessContext = {
      userId: '00000000-0000-0000-0000-000000000012',
      email: 'v@siris.vn',
      fullName: 'Người xem',
      permissions: new Set(['housekeeping_view']),
      facilityIds: new Set([f1]),
      isAdmin: false,
    }
    await expect(listHousekeepingMonth(db, viewer, { month: '2026-11' })).resolves.toBeTruthy()
    await expect(listTomorrowHousekeeping(db, viewer)).resolves.toBeTruthy()
    await expect(
      createManualHousekeepingTask(db, viewer, { facilityId: f1, roomId: r1, scheduledDate: '2026-11-20' }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('xem lịch hôm nay: chỉ lượt của hôm nay, kèm ghi chú của hồ sơ khách tách khỏi ghi chú lượt dọn', async () => {
    const [guest] = await db
      .insert(tenants)
      .values({
        kind: 'foreign',
        fullName: 'Kim Min',
        homeFacilityId: f1,
        note: 'Dị ứng nước lau sàn',
        profileStatus: 'needs_info',
      })
      .returning()
    const createdBy = '00000000-0000-0000-0000-000000000011'
    const task = { facilityId: f1, createdBy }
    await db
      .insert(housekeepingTasks)
      .values({ ...task, roomId: r1, tenantId: guest.id, scheduledDate: '2026-11-04', note: 'Thay ga' })
    await db.insert(housekeepingTasks).values({ ...task, roomId: r2, scheduledDate: '2026-11-05' })

    const res = await listTodayHousekeeping(db, hkOnlyCtx(f1), { today: '2026-11-04' })
    expect(res.date).toBe('2026-11-04')
    expect(res.items).toHaveLength(1)
    expect(res.items[0]).toMatchObject({ roomCode: '101', note: 'Thay ga', guestNote: 'Dị ứng nước lau sàn' })
  })
})
