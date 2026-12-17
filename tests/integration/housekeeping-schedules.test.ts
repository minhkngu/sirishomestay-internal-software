import { beforeEach, describe, expect, it } from 'vitest'
import { asc, eq } from 'drizzle-orm'
import { facilities, housekeepingTasks, rooms, userFacilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  addHousekeepingScheduleDates,
  createHousekeepingSchedule,
  ensureRecurringTasks,
  listHousekeepingSchedules,
  removeHousekeepingSchedule,
} from '@/modules/short-term/server/housekeeping/schedules'
import {
  createManualHousekeepingTask,
  deleteHousekeepingTask,
  listHousekeepingMonth,
  listTomorrowHousekeeping,
  moveHousekeepingTask,
  updateHousekeepingTask,
} from '@/modules/short-term/server/housekeeping/service'
import { checkoutShortTermStay, createShortTermStay } from '@/modules/short-term/server/stays/service'
import { buildScheduledTelegramDigest } from '@/modules/dashboard'
import { movedFrom } from '@/modules/short-term/domain/recurring-cleaning'
import { createTestDb } from '../helpers/db'

const TODAY = '2026-12-14'

const guestOnlyCtx = (facilityId: string): AccessContext => ({
  userId: '00000000-0000-0000-0000-000000000010',
  email: 'guest@siris.vn',
  fullName: 'Lễ tân',
  permissions: new Set(['short_term_guests']),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})

const hkCtx = (facilityId: string): AccessContext => ({
  userId: '00000000-0000-0000-0000-000000000011',
  email: 'hk@siris.vn',
  fullName: 'Buồng phòng',
  permissions: new Set(['housekeeping', 'housekeeping_delete']),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})

describe('lịch dọn định kỳ', () => {
  let db: DB
  let f1: string
  let r1: string

  beforeEach(async () => {
    db = await createTestDb()
    const [fac] = await db.insert(facilities).values({ code: 'F1', name: 'Cơ sở 1' }).returning()
    f1 = fac.id
    const [room] = await db.insert(rooms).values({ facilityId: f1, code: '101' }).returning()
    r1 = room.id
    const hkId = '00000000-0000-0000-0000-000000000011'
    await db.insert(userProfiles).values({ id: hkId, email: 'hk@siris.vn', fullName: 'Cô Lan' })
    await db.insert(userFacilities).values({ userId: hkId, facilityId: f1 })
    await db.insert(userPermissions).values({ userId: hkId, permission: 'housekeeping' })
  })

  const visits = () => db.select().from(housekeepingTasks).orderBy(asc(housekeepingTasks.scheduledDate))
  const tuesday = () =>
    createHousekeepingSchedule(
      db,
      hkCtx(f1),
      { kind: 'weekly', facilityId: f1, roomId: r1, weekdays: [2], startDate: TODAY },
      TODAY,
    )

  it('lịch thứ Ba sinh sẵn 60 ngày', async () => {
    const res = await tuesday()
    const rows = await visits()
    expect(res.created).toBe(9)
    expect(rows.map((t) => t.scheduledDate)).toHaveLength(9)
    expect(rows[0].scheduledDate).toBe('2026-12-15')
    expect(rows[8].scheduledDate).toBe('2027-02-09')
    expect(rows.every((t) => t.source === 'recurring' && t.plannedDate === t.scheduledDate)).toBe(true)
  })

  it('gọi sinh bù hai lần cùng lúc không trùng', async () => {
    await tuesday()
    await Promise.all([
      ensureRecurringTasks(db, { today: TODAY, until: '2027-03-01' }),
      ensureRecurringTasks(db, { today: TODAY, until: '2027-03-01' }),
    ])
    const dates = (await visits()).map((t) => t.scheduledDate)
    expect(new Set(dates).size).toBe(dates.length)
  })

  it('buổi đã xoá không được tạo lại', async () => {
    await tuesday()
    const target = (await visits()).find((t) => t.scheduledDate === '2026-12-22')!
    await deleteHousekeepingTask(db, hkCtx(f1), { taskId: target.id })
    await ensureRecurringTasks(db, { today: TODAY, until: '2027-03-01' })
    expect((await visits()).map((t) => t.scheduledDate)).not.toContain('2026-12-22')
  })

  it('phòng ngừng hoạt động không sinh thêm', async () => {
    await tuesday()
    await db.update(rooms).set({ isActive: false }).where(eq(rooms.id, r1))
    expect(await ensureRecurringTasks(db, { today: TODAY, until: '2027-03-01' })).toBe(0)
  })

  it('bỏ ngày phòng đã có buổi', async () => {
    await createManualHousekeepingTask(db, hkCtx(f1), { facilityId: f1, roomId: r1, scheduledDate: '2026-12-15' })
    await tuesday()
    const sameDay = (await visits()).filter((t) => t.scheduledDate === '2026-12-15')
    expect(sameDay.map((t) => t.source)).toEqual(['manual'])
  })

  it('tự chọn ngày, thêm ngày về sau', async () => {
    const { id } = await createHousekeepingSchedule(
      db,
      hkCtx(f1),
      { kind: 'dates', facilityId: f1, roomId: r1, dates: ['2026-12-20'] },
      TODAY,
    )
    await addHousekeepingScheduleDates(db, hkCtx(f1), { scheduleId: id, dates: ['2026-12-27'] }, TODAY)
    expect((await visits()).map((t) => t.scheduledDate)).toEqual(['2026-12-20', '2026-12-27'])
    const [item] = await listHousekeepingSchedules(db, hkCtx(f1), TODAY)
    expect(item.upcomingDates).toEqual(['2026-12-20', '2026-12-27'])
  })

  it('phòng ngừng hoạt động không thêm ngày được', async () => {
    const { id } = await createHousekeepingSchedule(
      db,
      hkCtx(f1),
      { kind: 'dates', facilityId: f1, roomId: r1, dates: ['2026-12-20'] },
      TODAY,
    )
    await db.update(rooms).set({ isActive: false }).where(eq(rooms.id, r1))
    await expect(
      addHousekeepingScheduleDates(db, hkCtx(f1), { scheduleId: id, dates: ['2026-12-27'] }, TODAY),
    ).rejects.toThrow(ValidationError)
  })

  it('mỗi phòng chỉ một lịch, gỡ rồi mới đặt lại được', async () => {
    const { id } = await tuesday()
    const second = { kind: 'dates', facilityId: f1, roomId: r1, dates: ['2026-12-20'] }
    await expect(createHousekeepingSchedule(db, hkCtx(f1), second, TODAY)).rejects.toThrow('đã có lịch định kỳ')
    expect(await listHousekeepingSchedules(db, hkCtx(f1), TODAY)).toHaveLength(1)

    await removeHousekeepingSchedule(db, hkCtx(f1), { scheduleId: id }, TODAY)
    await createHousekeepingSchedule(db, hkCtx(f1), second, TODAY)
    expect(await listHousekeepingSchedules(db, hkCtx(f1), TODAY)).toHaveLength(1)
  })

  it('gỡ lịch chỉ xoá buổi chưa dọn từ hôm nay', async () => {
    const { id } = await tuesday()
    const rows = await visits()
    await updateHousekeepingTask(db, hkCtx(f1), { taskId: rows[0].id, status: 'done' })
    await moveHousekeepingTask(db, hkCtx(f1), { taskId: rows[1].id, scheduledDate: '2026-12-23', sortOrder: 0 })
    // Hôm nay là 30/12: buổi 29/12 đã quá hạn nên giữ lại.
    await removeHousekeepingSchedule(db, hkCtx(f1), { scheduleId: id }, '2026-12-30')
    expect((await visits()).map((t) => t.scheduledDate)).toEqual(['2026-12-15', '2026-12-23', '2026-12-29'])
    expect(await listHousekeepingSchedules(db, hkCtx(f1), TODAY)).toEqual([])
    expect(await ensureRecurringTasks(db, { today: TODAY, until: '2027-03-01' })).toBe(0)
  })

  it('ngày quá khứ, thiếu thứ, sai quyền bị từ chối', async () => {
    const base = { kind: 'weekly', facilityId: f1, roomId: r1, weekdays: [2], startDate: TODAY }
    await expect(
      createHousekeepingSchedule(db, hkCtx(f1), { ...base, startDate: '2026-12-13' }, TODAY),
    ).rejects.toThrow(ValidationError)
    await expect(createHousekeepingSchedule(db, hkCtx(f1), { ...base, weekdays: [] }, TODAY)).rejects.toThrow(
      ValidationError,
    )
    await expect(createHousekeepingSchedule(db, guestOnlyCtx(f1), base, TODAY)).rejects.toThrow(ForbiddenError)
  })

  const stayInRoom = () =>
    createShortTermStay(db, guestOnlyCtx(f1), {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-12-14',
      checkOutDate: '2026-12-30',
      contactChannel: 'whatsapp',
      contactHandle: '+84901234567',
      guests: [{ fullName: 'Alice' }],
    })

  it('mở tháng xa thì sinh bù', async () => {
    await tuesday()
    const res = await listHousekeepingMonth(db, hkCtx(f1), { month: '2027-04', today: TODAY })
    expect(res.tasks.map((t) => t.scheduledDate)).toContain('2027-04-13')
  })

  it('dời giữ ngày gốc, dời về thì như cũ', async () => {
    await tuesday()
    const target = (await visits()).find((t) => t.scheduledDate === '2026-12-22')!
    const moved = await moveHousekeepingTask(db, hkCtx(f1), {
      taskId: target.id,
      scheduledDate: '2026-12-23',
      sortOrder: 0,
    })
    expect(movedFrom(moved)).toBe('2026-12-22')
    const back = await moveHousekeepingTask(db, hkCtx(f1), {
      taskId: target.id,
      scheduledDate: '2026-12-22',
      sortOrder: 0,
    })
    expect(movedFrom(back)).toBeNull()
  })

  it('đổi thứ tự trong ngày không đặt ngày gốc', async () => {
    const task = await createManualHousekeepingTask(db, hkCtx(f1), {
      facilityId: f1,
      roomId: r1,
      scheduledDate: '2026-12-16',
    })
    const same = await moveHousekeepingTask(db, hkCtx(f1), {
      taskId: task.id,
      scheduledDate: '2026-12-16',
      sortOrder: 3,
    })
    expect(same.plannedDate).toBeNull()
  })

  it('buổi định kỳ hiện khách đang ở', async () => {
    await stayInRoom()
    await tuesday()
    const res = await listTomorrowHousekeeping(db, hkCtx(f1), { today: TODAY })
    expect(res.items[0]).toMatchObject({ guestName: 'Alice', contactChannel: 'whatsapp', stayId: null })
  })

  it('trả phòng không xoá buổi định kỳ', async () => {
    const stay = await stayInRoom()
    await tuesday()
    const before = (await visits()).length
    await checkoutShortTermStay(db, guestOnlyCtx(f1), { stayId: stay.id, effectiveDate: '2026-12-16' })
    expect((await visits()).length).toBe(before)
  })

  it('tin Telegram ngày mai có buổi vừa sinh bù', async () => {
    await tuesday()
    const digest = await buildScheduledTelegramDigest(db, {
      eventType: 'housekeeping_tomorrow',
      facilityIds: [f1],
      today: '2027-03-01',
    })
    expect(digest?.text).toContain('101')
  })
})
