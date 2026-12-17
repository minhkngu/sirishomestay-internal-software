import { and, asc, eq, gte, inArray, isNull, lt, or } from 'drizzle-orm'
import { facilities, housekeepingSchedules, housekeepingTasks, rooms, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanDelete, facilityScope, NotFoundError, type AccessContext } from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import type { HousekeepingScheduleKind } from '../../domain/constants'
import { scheduleHorizon, weeklyDates, weeklyLabel } from '../../domain/recurring-cleaning'
import { parseWithValidation } from '../stays/schemas'
import { assertCanAccessHousekeeping, assertValidAssignee } from './access'
import { addScheduleDatesSchema, createScheduleSchema, removeScheduleSchema } from './schemas'

export type HousekeepingScheduleItem = {
  id: string
  facilityId: string
  facilityName: string
  roomId: string
  roomCode: string
  kind: HousekeepingScheduleKind
  weekdays: number[]
  /** Các buổi chưa dọn từ hôm nay trở đi. */
  upcomingDates: string[]
  assignedName: string | null
  note: string
}

type Schedule = typeof housekeepingSchedules.$inferSelect
type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]

const PAST_DATE = 'Ngày không được trước hôm nay'
const ROOM_HAS_SCHEDULE = 'Phòng này đã có lịch định kỳ, gỡ lịch cũ trước khi đặt lịch mới'

/** Chèn buổi cho các ngày đã cho; bỏ ngày phòng đã có buổi dọn. Trả về số buổi mới. */
async function insertScheduleDates(tx: Tx, schedule: Schedule, dates: string[]): Promise<number> {
  if (dates.length === 0) return 0
  const taken = await tx
    .select({ date: housekeepingTasks.scheduledDate })
    .from(housekeepingTasks)
    .where(and(eq(housekeepingTasks.roomId, schedule.roomId), inArray(housekeepingTasks.scheduledDate, dates)))
  const takenDates = new Set(taken.map((t) => t.date))
  const free = [...new Set(dates)].filter((d) => !takenDates.has(d))
  if (free.length === 0) return 0

  const inserted = await tx
    .insert(housekeepingTasks)
    .values(
      free.map((d) => ({
        facilityId: schedule.facilityId,
        roomId: schedule.roomId,
        scheduleId: schedule.id,
        scheduledDate: d,
        plannedDate: d,
        source: 'recurring' as const,
        status: 'pending' as const,
        assignedTo: schedule.assignedTo,
        note: schedule.note,
      })),
    )
    .onConflictDoNothing()
    .returning()
  return inserted.length
}

/** Khoá dòng lịch đang chạy để hai lượt gọi cùng lúc không sinh trùng. */
async function lockSchedule(tx: Tx, id: string): Promise<Schedule | undefined> {
  const [schedule] = await tx
    .select()
    .from(housekeepingSchedules)
    .where(and(eq(housekeepingSchedules.id, id), eq(housekeepingSchedules.isActive, true)))
    .for('update')
  return schedule
}

async function fillWeekly(tx: Tx, schedule: Schedule, today: string, until: string): Promise<number> {
  if (schedule.generatedUntil && schedule.generatedUntil >= until) return 0
  const next = schedule.generatedUntil ? addDays(schedule.generatedUntil, 1) : today
  const from = [schedule.startDate, today, next].sort()[2]
  const created = await insertScheduleDates(tx, schedule, weeklyDates(schedule.weekdays, from, until))
  await tx
    .update(housekeepingSchedules)
    .set({ generatedUntil: until, updatedAt: new Date() })
    .where(eq(housekeepingSchedules.id, schedule.id))
  return created
}

/**
 * Sinh bù buổi cho mọi lịch thứ cố định đang chạy. Việc của hệ thống nên không nhận `ctx`:
 * chỉ tạo buổi cho lịch đã được người có quyền đặt.
 */
export async function ensureRecurringTasks(db: DB, opts: { today?: string; until?: string } = {}): Promise<number> {
  const today = opts.today ?? todayVN()
  const until = opts.until ?? scheduleHorizon(today)
  const due = await db
    .select({ id: housekeepingSchedules.id })
    .from(housekeepingSchedules)
    .innerJoin(rooms, eq(rooms.id, housekeepingSchedules.roomId))
    .innerJoin(facilities, eq(facilities.id, housekeepingSchedules.facilityId))
    .where(
      and(
        eq(housekeepingSchedules.kind, 'weekly'),
        eq(housekeepingSchedules.isActive, true),
        eq(rooms.isActive, true),
        eq(facilities.isActive, true),
        or(isNull(housekeepingSchedules.generatedUntil), lt(housekeepingSchedules.generatedUntil, until)),
      ),
    )

  let created = 0
  for (const { id } of due) {
    created += await db.transaction(async (tx) => {
      const schedule = await lockSchedule(tx, id)
      return schedule ? fillWeekly(tx, schedule, today, until) : 0
    })
  }
  return created
}

export async function createHousekeepingSchedule(db: DB, ctx: AccessContext, rawInput: unknown, today = todayVN()) {
  const input = parseWithValidation(createScheduleSchema, rawInput)
  assertCan(ctx, 'housekeeping', input.facilityId)
  await assertValidAssignee(db, input.assignedTo)

  const dates = input.kind === 'dates' ? [...input.dates].sort() : []
  const startDate = input.kind === 'weekly' ? input.startDate : dates[0]
  if (startDate < today) {
    throw new ValidationError(PAST_DATE, { [input.kind === 'weekly' ? 'startDate' : 'dates']: PAST_DATE })
  }

  const [room] = await db
    .select({ id: rooms.id, code: rooms.code })
    .from(rooms)
    .innerJoin(facilities, eq(facilities.id, rooms.facilityId))
    .where(
      and(
        eq(rooms.id, input.roomId),
        eq(rooms.facilityId, input.facilityId),
        eq(rooms.isActive, true),
        eq(facilities.isActive, true),
      ),
    )
  if (!room) throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không hợp lệ' })

  return db.transaction(async (tx) => {
    // Khoá dòng phòng để hai người đặt cùng lúc không tạo ra hai lịch.
    await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, room.id)).for('no key update')
    const [existing] = await tx
      .select({ id: housekeepingSchedules.id })
      .from(housekeepingSchedules)
      .where(and(eq(housekeepingSchedules.roomId, room.id), eq(housekeepingSchedules.isActive, true)))
    if (existing) throw new ValidationError(ROOM_HAS_SCHEDULE, { roomId: ROOM_HAS_SCHEDULE })

    const [schedule] = await tx
      .insert(housekeepingSchedules)
      .values({
        facilityId: input.facilityId,
        roomId: room.id,
        kind: input.kind,
        weekdays: input.kind === 'weekly' ? [...new Set(input.weekdays)].sort((a, b) => a - b) : [],
        startDate,
        assignedTo: input.assignedTo ?? null,
        note: input.note,
        createdBy: ctx.userId,
      })
      .returning()

    const created =
      input.kind === 'weekly'
        ? await fillWeekly(tx, schedule, today, scheduleHorizon(today))
        : await insertScheduleDates(tx, schedule, dates)

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'housekeeping_schedule',
      entityId: schedule.id,
      facilityId: schedule.facilityId,
      summary: `Đặt lịch dọn định kỳ phòng ${room.code}: ${
        schedule.kind === 'weekly' ? weeklyLabel(schedule.weekdays) : `${dates.length} ngày tự chọn`
      }`,
    })
    return { id: schedule.id, created }
  })
}

/** Lịch đang chạy kèm mã phòng; báo không tìm thấy nếu đã gỡ. */
async function loadActiveSchedule(db: DB, scheduleId: string) {
  const [row] = await db
    .select({
      schedule: housekeepingSchedules,
      roomCode: rooms.code,
      roomActive: rooms.isActive,
      facilityActive: facilities.isActive,
    })
    .from(housekeepingSchedules)
    .innerJoin(rooms, eq(rooms.id, housekeepingSchedules.roomId))
    .innerJoin(facilities, eq(facilities.id, housekeepingSchedules.facilityId))
    .where(and(eq(housekeepingSchedules.id, scheduleId), eq(housekeepingSchedules.isActive, true)))
  if (!row) throw new NotFoundError()
  return row
}

export async function addHousekeepingScheduleDates(db: DB, ctx: AccessContext, rawInput: unknown, today = todayVN()) {
  const input = parseWithValidation(addScheduleDatesSchema, rawInput)
  const { schedule, roomCode, roomActive, facilityActive } = await loadActiveSchedule(db, input.scheduleId)
  assertCan(ctx, 'housekeeping', schedule.facilityId)
  if (!roomActive || !facilityActive) throw new ValidationError('Phòng hoặc cơ sở đã ngừng hoạt động')
  if (schedule.kind !== 'dates') throw new ValidationError('Lịch thứ cố định không thêm ngày lẻ được')
  if (input.dates.some((d) => d < today)) throw new ValidationError(PAST_DATE, { dates: PAST_DATE })

  return db.transaction(async (tx) => {
    const locked = await lockSchedule(tx, schedule.id)
    if (!locked) throw new NotFoundError()
    const created = await insertScheduleDates(tx, locked, input.dates)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'housekeeping_schedule',
      entityId: locked.id,
      facilityId: locked.facilityId,
      summary: `Thêm ${created} ngày vào lịch dọn định kỳ phòng ${roomCode}`,
    })
    return { created }
  })
}

export async function removeHousekeepingSchedule(db: DB, ctx: AccessContext, rawInput: unknown, today = todayVN()) {
  const input = parseWithValidation(removeScheduleSchema, rawInput)
  const { schedule, roomCode } = await loadActiveSchedule(db, input.scheduleId)
  assertCan(ctx, 'housekeeping', schedule.facilityId)
  assertCanDelete(ctx, 'housekeeping', schedule.facilityId)

  return db.transaction(async (tx) => {
    // Cập nhật trước để giữ khoá dòng lịch, lượt sinh bù đang chạy không chèn thêm sau khi xoá.
    await tx
      .update(housekeepingSchedules)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(housekeepingSchedules.id, schedule.id))
    const removed = await tx
      .delete(housekeepingTasks)
      .where(
        and(
          eq(housekeepingTasks.scheduleId, schedule.id),
          eq(housekeepingTasks.status, 'pending'),
          gte(housekeepingTasks.scheduledDate, today),
        ),
      )
      .returning()
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'housekeeping_schedule',
      entityId: schedule.id,
      facilityId: schedule.facilityId,
      summary: `Gỡ lịch dọn định kỳ phòng ${roomCode}, xoá ${removed.length} buổi chưa dọn`,
    })
    return { removed: removed.length }
  })
}

export async function listHousekeepingSchedules(
  db: DB,
  ctx: AccessContext,
  today = todayVN(),
): Promise<HousekeepingScheduleItem[]> {
  assertCanAccessHousekeeping(ctx, undefined, true)
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []

  const rows = await db
    .select({
      id: housekeepingSchedules.id,
      facilityId: housekeepingSchedules.facilityId,
      facilityName: facilities.name,
      roomId: housekeepingSchedules.roomId,
      roomCode: rooms.code,
      kind: housekeepingSchedules.kind,
      weekdays: housekeepingSchedules.weekdays,
      assignedName: userProfiles.fullName,
      note: housekeepingSchedules.note,
    })
    .from(housekeepingSchedules)
    .innerJoin(rooms, eq(rooms.id, housekeepingSchedules.roomId))
    .innerJoin(facilities, eq(facilities.id, housekeepingSchedules.facilityId))
    .leftJoin(userProfiles, eq(userProfiles.id, housekeepingSchedules.assignedTo))
    .where(
      and(
        eq(housekeepingSchedules.isActive, true),
        scope === 'all' ? undefined : inArray(housekeepingSchedules.facilityId, scope),
      ),
    )
    .orderBy(asc(facilities.name), asc(rooms.code))
  if (rows.length === 0) return []

  const tasks = await db
    .select({ scheduleId: housekeepingTasks.scheduleId, date: housekeepingTasks.scheduledDate })
    .from(housekeepingTasks)
    .where(
      and(
        inArray(
          housekeepingTasks.scheduleId,
          rows.map((r) => r.id),
        ),
        eq(housekeepingTasks.status, 'pending'),
        gte(housekeepingTasks.scheduledDate, today),
      ),
    )
    .orderBy(asc(housekeepingTasks.scheduledDate))

  return rows.map((r) => ({
    ...r,
    upcomingDates: tasks.filter((t) => t.scheduleId === r.id).map((t) => t.date),
  }))
}
