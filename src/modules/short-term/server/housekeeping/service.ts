import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, or } from 'drizzle-orm'
import {
  facilities,
  housekeepingTasks,
  rooms,
  shortTermGuests,
  shortTermStays,
  tenants,
  userFacilities,
  userPermissions,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  can,
  facilityScope,
  ForbiddenError,
  NotFoundError,
  type AccessContext,
  canView,
} from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { getSettings, recordAudit } from '@/modules/platform'
import { displayName, isTenantVisible } from '@/modules/tenants'
import type { HousekeepingSource, HousekeepingStatus } from '../../domain/constants'
import {
  detectStaleRoomChangeTasks,
  generateExtensionCleaningDates,
  generateInitialCleaningDates,
  monthGridRange,
  type StaleCheckStay,
  type StaleRoomChangeWarning,
} from '../../domain/housekeeping-schedule'
import { scheduleHorizon } from '../../domain/recurring-cleaning'
import { parseWithValidation } from '../stays/schemas'
import { assertCanAccessHousekeeping, assertValidAssignee } from './access'
import { ensureRecurringTasks } from './schedules'
import {
  createManualTaskSchema,
  deleteTaskSchema,
  generateAutoTasksSchema,
  listMonthSchema,
  listTomorrowSchema,
  moveTaskSchema,
  updateTaskSchema,
} from './schemas'

export type HousekeepingTaskItem = {
  id: string
  facilityId: string
  facilityCode: string
  facilityName: string
  roomId: string
  roomCode: string
  stayId: string | null
  tenantId: string | null
  scheduledDate: string
  sortOrder: number
  source: HousekeepingSource
  /** Ngày gốc theo lịch; khác scheduledDate nghĩa là đã dời. */
  plannedDate: string | null
  status: HousekeepingStatus
  assignedTo: string | null
  assignedName: string | null
  guestNotifiedAt: string | null
  note: string
  /** Ghi chú về khách (hồ sơ khách, lượt ở), khác `note` là ghi chú của riêng lượt dọn. Rỗng nếu không có. */
  guestNote: string
  guestName: string | null
  contactChannel: string | null
  contactHandle: string | null
  canViewGuest: boolean
  staleRoomChangeWarning: StaleRoomChangeWarning | null
}

async function loadActiveStaysForStaleCheck(
  db: DB,
  facilityIds: string[],
): Promise<(StaleCheckStay & { contactChannel: string | null; note: string })[]> {
  if (facilityIds.length === 0) return []
  const stays = await db
    .select({
      id: shortTermStays.id,
      facilityId: shortTermStays.facilityId,
      roomId: shortTermStays.roomId,
      roomCode: rooms.code,
      checkInDate: shortTermStays.checkInDate,
      checkOutDate: shortTermStays.checkOutDate,
      contactChannel: shortTermStays.contactChannel,
      contactHandle: shortTermStays.contactHandle,
      note: shortTermStays.note,
      createdAt: shortTermStays.createdAt,
    })
    .from(shortTermStays)
    .innerJoin(rooms, eq(rooms.id, shortTermStays.roomId))
    .where(
      and(
        inArray(shortTermStays.facilityId, facilityIds),
        eq(shortTermStays.status, 'checked_in'),
        isNotNull(shortTermStays.facilityId),
        isNotNull(shortTermStays.roomId),
        isNotNull(shortTermStays.checkInDate),
        isNotNull(shortTermStays.checkOutDate),
      ),
    )

  if (stays.length === 0) return []
  const guests = await db
    .select({
      stayId: shortTermGuests.stayId,
      fullName: shortTermGuests.fullName,
      idNumber: shortTermGuests.idNumber,
      isPrimary: shortTermGuests.isPrimary,
      createdAt: shortTermGuests.createdAt,
    })
    .from(shortTermGuests)
    .where(
      inArray(
        shortTermGuests.stayId,
        stays.map((s) => s.id),
      ),
    )
    .orderBy(desc(shortTermGuests.isPrimary), asc(shortTermGuests.createdAt))

  const primaryByStay = new Map<string, { fullName: string; idNumber: string }>()
  for (const g of guests) {
    if (!primaryByStay.has(g.stayId)) primaryByStay.set(g.stayId, { fullName: g.fullName, idNumber: g.idNumber })
  }

  return stays
    .filter((s) => Boolean(s.facilityId && s.roomId && s.checkInDate && s.checkOutDate))
    .map((s) => ({
      ...s,
      facilityId: s.facilityId!,
      roomId: s.roomId!,
      checkInDate: s.checkInDate!,
      checkOutDate: s.checkOutDate!,
      createdAt: s.createdAt.toISOString(),
      primaryGuest: primaryByStay.get(s.id) ?? null,
    }))
}

async function hydrateTasks(
  db: DB,
  ctx: AccessContext,
  rows: {
    id: string
    facilityId: string
    facilityCode: string
    facilityName: string
    roomId: string
    roomCode: string
    stayId: string | null
    tenantId: string | null
    scheduledDate: string
    sortOrder: number
    source: HousekeepingSource
    plannedDate: string | null
    status: HousekeepingStatus
    assignedTo: string | null
    assignedName: string | null
    guestNotifiedAt: Date | null
    note: string
    contactChannel: string | null
    contactHandle: string | null
    stayNote: string | null
  }[],
): Promise<HousekeepingTaskItem[]> {
  if (rows.length === 0) return []

  const stayIds = [...new Set(rows.map((r) => r.stayId).filter((x): x is string => Boolean(x)))]
  const guestNameByStay = new Map<string, string>()
  const guestNoteByStay = new Map<string, string>()
  if (stayIds.length > 0) {
    const guests = await db
      .select({
        stayId: shortTermGuests.stayId,
        fullName: shortTermGuests.fullName,
        isPrimary: shortTermGuests.isPrimary,
        note: shortTermGuests.note,
        createdAt: shortTermGuests.createdAt,
      })
      .from(shortTermGuests)
      .where(inArray(shortTermGuests.stayId, stayIds))
      .orderBy(desc(shortTermGuests.isPrimary), asc(shortTermGuests.createdAt))
    for (const g of guests) {
      if (!guestNameByStay.has(g.stayId)) guestNameByStay.set(g.stayId, g.fullName)
      if (g.note && !guestNoteByStay.has(g.stayId)) guestNoteByStay.set(g.stayId, g.note)
    }
  }

  const tenantIds = [...new Set(rows.map((r) => r.tenantId).filter((x): x is string => Boolean(x)))]
  const customers = new Map(
    tenantIds.length === 0
      ? []
      : (await db.select().from(tenants).where(inArray(tenants.id, tenantIds))).map((t) => [t.id, t] as const),
  )

  const facilityIds = [...new Set(rows.map((r) => r.facilityId))]
  const activeStays = await loadActiveStaysForStaleCheck(db, facilityIds)
  const warnings = detectStaleRoomChangeTasks(
    rows.map((r) => ({
      id: r.id,
      facilityId: r.facilityId,
      roomId: r.roomId,
      stayId: r.stayId,
      status: r.status,
    })),
    activeStays,
  )

  return rows.map((r) => {
    // Buổi định kỳ không gắn lượt ở: hiện khách đang ở phòng vào ngày dọn để nhắn báo.
    const staying =
      r.source === 'recurring' && !r.stayId && !r.tenantId
        ? activeStays.find(
            (s) => s.roomId === r.roomId && s.checkInDate <= r.scheduledDate && r.scheduledDate <= s.checkOutDate,
          )
        : undefined
    // Đã gắn hồ sơ khách thì tên và kênh nhắn báo lấy từ hồ sơ; dữ liệu lượt ở chỉ còn cho dòng cũ.
    const customer = r.tenantId ? customers.get(r.tenantId) : undefined
    const legacyName = r.stayId ? (guestNameByStay.get(r.stayId) ?? null) : (staying?.primaryGuest?.fullName ?? null)
    const guestNotes = [
      customer?.note,
      r.stayId ? guestNoteByStay.get(r.stayId) : undefined,
      r.stayId ? r.stayNote : staying?.note,
    ]
    return {
      id: r.id,
      facilityId: r.facilityId,
      facilityCode: r.facilityCode,
      facilityName: r.facilityName,
      roomId: r.roomId,
      roomCode: r.roomCode,
      stayId: r.stayId,
      tenantId: r.tenantId,
      scheduledDate: r.scheduledDate,
      sortOrder: r.sortOrder,
      source: r.source,
      plannedDate: r.plannedDate,
      status: r.status,
      assignedTo: r.assignedTo,
      assignedName: r.assignedName,
      guestNotifiedAt: r.guestNotifiedAt ? r.guestNotifiedAt.toISOString() : null,
      note: r.note,
      guestNote: [...new Set(guestNotes.map((n) => n?.trim()).filter(Boolean))].join(' · '),
      guestName: customer ? displayName(customer) : legacyName,
      contactChannel: customer?.contactHandle
        ? customer.contactChannel
        : staying
          ? staying.contactChannel
          : r.contactChannel,
      contactHandle: customer?.contactHandle || (staying ? staying.contactHandle : r.contactHandle),
      canViewGuest: can(ctx, 'tenants', r.facilityId),
      staleRoomChangeWarning: warnings.get(r.id) ?? null,
    }
  })
}

export async function listHousekeepingStaff(db: DB, ctx: AccessContext) {
  assertCanAccessHousekeeping(ctx, undefined, true)
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []

  const rows = await db
    .select({
      id: userProfiles.id,
      fullName: userProfiles.fullName,
      facilityId: userFacilities.facilityId,
      isAdmin: userProfiles.isAdmin,
    })
    .from(userProfiles)
    .leftJoin(
      userPermissions,
      and(eq(userPermissions.userId, userProfiles.id), eq(userPermissions.permission, 'housekeeping')),
    )
    .leftJoin(userFacilities, eq(userFacilities.userId, userProfiles.id))
    .where(
      and(
        eq(userProfiles.isActive, true),
        or(eq(userPermissions.permission, 'housekeeping'), eq(userProfiles.isAdmin, true)),
      ),
    )

  const map = new Map<string, { id: string; fullName: string; facilityIds: string[]; isAdmin: boolean }>()
  for (const r of rows) {
    const cur = map.get(r.id) ?? { id: r.id, fullName: r.fullName, facilityIds: [], isAdmin: r.isAdmin }
    if (r.facilityId && !cur.facilityIds.includes(r.facilityId)) cur.facilityIds.push(r.facilityId)
    map.set(r.id, cur)
  }

  return [...map.values()].filter((u) => {
    if (scope === 'all' || u.isAdmin) return true
    return u.facilityIds.some((fid) => scope.includes(fid))
  })
}

export async function listHousekeepingMonth(db: DB, ctx: AccessContext, rawInput: unknown) {
  assertCanAccessHousekeeping(ctx, undefined, true)
  const input = parseWithValidation(listMonthSchema, rawInput)
  if (input.facilityId) assertCanAccessHousekeeping(ctx, input.facilityId, true)

  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return { tasks: [], assignees: [] }

  const { start, end } = monthGridRange(input.month)
  const today = input.today ?? todayVN()
  await ensureRecurringTasks(db, { today, until: scheduleHorizon(today, end) })

  const conds = [
    gte(housekeepingTasks.scheduledDate, start),
    lte(housekeepingTasks.scheduledDate, end),
    scope === 'all' ? undefined : inArray(housekeepingTasks.facilityId, scope),
    input.facilityId ? eq(housekeepingTasks.facilityId, input.facilityId) : undefined,
    input.status ? eq(housekeepingTasks.status, input.status) : undefined,
    input.assignedTo ? eq(housekeepingTasks.assignedTo, input.assignedTo) : undefined,
  ].filter(Boolean)

  const rows = await db
    .select({
      id: housekeepingTasks.id,
      facilityId: housekeepingTasks.facilityId,
      facilityCode: facilities.code,
      facilityName: facilities.name,
      roomId: housekeepingTasks.roomId,
      roomCode: rooms.code,
      stayId: housekeepingTasks.stayId,
      tenantId: housekeepingTasks.tenantId,
      scheduledDate: housekeepingTasks.scheduledDate,
      sortOrder: housekeepingTasks.sortOrder,
      source: housekeepingTasks.source,
      plannedDate: housekeepingTasks.plannedDate,
      status: housekeepingTasks.status,
      assignedTo: housekeepingTasks.assignedTo,
      assignedName: userProfiles.fullName,
      guestNotifiedAt: housekeepingTasks.guestNotifiedAt,
      note: housekeepingTasks.note,
      contactChannel: shortTermStays.contactChannel,
      contactHandle: shortTermStays.contactHandle,
      stayNote: shortTermStays.note,
    })
    .from(housekeepingTasks)
    .innerJoin(facilities, eq(facilities.id, housekeepingTasks.facilityId))
    .innerJoin(rooms, eq(rooms.id, housekeepingTasks.roomId))
    .leftJoin(shortTermStays, eq(shortTermStays.id, housekeepingTasks.stayId))
    .leftJoin(userProfiles, eq(userProfiles.id, housekeepingTasks.assignedTo))
    .where(and(...conds))
    .orderBy(
      asc(housekeepingTasks.scheduledDate),
      asc(facilities.name),
      asc(housekeepingTasks.sortOrder),
      asc(rooms.code),
    )

  const [tasks, assignees] = await Promise.all([hydrateTasks(db, ctx, rows), listHousekeepingStaff(db, ctx)])
  return { tasks, assignees }
}

/** Lượt dọn của đúng một ngày, trong phạm vi cơ sở của người xem. */
async function listDayTasks(db: DB, ctx: AccessContext, date: string, facilityId?: string) {
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []

  const conds = [
    eq(housekeepingTasks.scheduledDate, date),
    scope === 'all' ? undefined : inArray(housekeepingTasks.facilityId, scope),
    facilityId ? eq(housekeepingTasks.facilityId, facilityId) : undefined,
  ].filter(Boolean)

  const rows = await db
    .select({
      id: housekeepingTasks.id,
      facilityId: housekeepingTasks.facilityId,
      facilityCode: facilities.code,
      facilityName: facilities.name,
      roomId: housekeepingTasks.roomId,
      roomCode: rooms.code,
      stayId: housekeepingTasks.stayId,
      tenantId: housekeepingTasks.tenantId,
      scheduledDate: housekeepingTasks.scheduledDate,
      sortOrder: housekeepingTasks.sortOrder,
      source: housekeepingTasks.source,
      plannedDate: housekeepingTasks.plannedDate,
      status: housekeepingTasks.status,
      assignedTo: housekeepingTasks.assignedTo,
      assignedName: userProfiles.fullName,
      guestNotifiedAt: housekeepingTasks.guestNotifiedAt,
      note: housekeepingTasks.note,
      contactChannel: shortTermStays.contactChannel,
      contactHandle: shortTermStays.contactHandle,
      stayNote: shortTermStays.note,
    })
    .from(housekeepingTasks)
    .innerJoin(facilities, eq(facilities.id, housekeepingTasks.facilityId))
    .innerJoin(rooms, eq(rooms.id, housekeepingTasks.roomId))
    .leftJoin(shortTermStays, eq(shortTermStays.id, housekeepingTasks.stayId))
    .leftJoin(userProfiles, eq(userProfiles.id, housekeepingTasks.assignedTo))
    .where(and(...conds))
    .orderBy(asc(facilities.name), asc(housekeepingTasks.sortOrder), asc(rooms.code))

  return hydrateTasks(db, ctx, rows)
}

export async function listTodayHousekeeping(db: DB, ctx: AccessContext, rawInput?: unknown) {
  assertCanAccessHousekeeping(ctx, undefined, true)
  const input = parseWithValidation(listTomorrowSchema, rawInput)
  if (input?.facilityId) assertCanAccessHousekeeping(ctx, input.facilityId, true)

  const today = input?.today ?? todayVN()
  await ensureRecurringTasks(db, { today: input?.today })
  return { date: today, items: await listDayTasks(db, ctx, today, input?.facilityId) }
}

export async function listTomorrowHousekeeping(db: DB, ctx: AccessContext, rawInput?: unknown) {
  assertCanAccessHousekeeping(ctx, undefined, true)
  const input = parseWithValidation(listTomorrowSchema, rawInput)
  if (input?.facilityId) assertCanAccessHousekeeping(ctx, input.facilityId, true)

  const tomorrow = addDays(input?.today ?? todayVN(), 1)
  await ensureRecurringTasks(db, { today: input?.today })
  const settings = await getSettings(db)
  const items = await listDayTasks(db, ctx, tomorrow, input?.facilityId)
  return { date: tomorrow, template: settings.housekeepingMessageTemplate, items }
}

export async function getTomorrowUnnotifiedCount(db: DB, ctx: AccessContext, today = todayVN()): Promise<number> {
  if (!canView(ctx, 'housekeeping') && !canView(ctx, 'tenants')) return 0
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return 0

  const tomorrow = addDays(today, 1)
  await ensureRecurringTasks(db, { today })
  const rows = await db
    .select({ id: housekeepingTasks.id })
    .from(housekeepingTasks)
    .where(
      and(
        eq(housekeepingTasks.scheduledDate, tomorrow),
        eq(housekeepingTasks.status, 'pending'),
        isNull(housekeepingTasks.guestNotifiedAt),
        scope === 'all' ? undefined : inArray(housekeepingTasks.facilityId, scope),
      ),
    )
  return rows.length
}

/** Khách chọn từ danh bạ phải nằm trong phạm vi người đang ghi. */
async function assertPickedCustomer(db: DB, ctx: AccessContext, tenantId: string | null | undefined) {
  if (tenantId && !(await isTenantVisible(db, ctx, tenantId))) {
    throw new ValidationError('Không tìm thấy khách đã chọn', { tenantId: 'Khách không hợp lệ' })
  }
}

/** Lượt ở cũ đang mở của phòng, chỉ khi khoảng ngày của lượt còn chạm ngày cần dọn. */
async function legacyStayAt(db: DB, roomId: string, from: string, to: string): Promise<string | null> {
  const [stay] = await db
    .select({ id: shortTermStays.id })
    .from(shortTermStays)
    .where(
      and(
        eq(shortTermStays.roomId, roomId),
        eq(shortTermStays.status, 'checked_in'),
        lte(shortTermStays.checkInDate, to),
        gte(shortTermStays.checkOutDate, from),
      ),
    )
    .orderBy(desc(shortTermStays.createdAt))
    .limit(1)
  return stay?.id ?? null
}

export async function createManualHousekeepingTask(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(createManualTaskSchema, rawInput)
  assertCan(ctx, 'housekeeping', input.facilityId)
  await assertValidAssignee(db, input.assignedTo)

  const [room] = await db
    .select({ id: rooms.id, code: rooms.code })
    .from(rooms)
    .where(and(eq(rooms.id, input.roomId), eq(rooms.facilityId, input.facilityId)))
  if (!room) throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không hợp lệ' })
  await assertPickedCustomer(db, ctx, input.tenantId)

  let resolvedStayId: string | null = null
  if (input.stayId) {
    const [st] = await db
      .select({ id: shortTermStays.id, facilityId: shortTermStays.facilityId })
      .from(shortTermStays)
      .where(eq(shortTermStays.id, input.stayId))
    if (!st) throw new ValidationError('Lượt ở ngắn hạn không tồn tại', { stayId: 'Khách không hợp lệ' })
    if (st.facilityId && st.facilityId !== input.facilityId) {
      throw new ValidationError('Lượt ở ngắn hạn không thuộc cơ sở đã chọn', { stayId: 'Khách không hợp lệ' })
    }
    resolvedStayId = st.id
  } else if (!input.tenantId) {
    resolvedStayId = await legacyStayAt(db, room.id, input.scheduledDate, input.scheduledDate)
  }

  const [created] = await db.transaction(async (tx) => {
    const [task] = await tx
      .insert(housekeepingTasks)
      .values({
        facilityId: input.facilityId,
        roomId: room.id,
        stayId: resolvedStayId,
        tenantId: input.tenantId ?? null,
        scheduledDate: input.scheduledDate,
        source: 'manual',
        status: 'pending',
        assignedTo: input.assignedTo ?? null,
        note: input.note,
      })
      .returning()

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'housekeeping_task',
      entityId: task.id,
      facilityId: input.facilityId,
      summary: `Thêm lượt dọn phòng ${room.code} ngày ${input.scheduledDate}`,
    })
    return [task]
  })
  return created
}

export async function moveHousekeepingTask(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(moveTaskSchema, rawInput)
  const [task] = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.id, input.taskId))
  if (!task) throw new NotFoundError()
  assertCan(ctx, 'housekeeping', task.facilityId)

  const [updated] = await db
    .update(housekeepingTasks)
    .set({
      scheduledDate: input.scheduledDate,
      sortOrder: input.sortOrder,
      // Lần dời đầu tiên giữ lại ngày cũ để hiện thẻ "Dời ngày".
      ...(input.scheduledDate !== task.scheduledDate && { plannedDate: task.plannedDate ?? task.scheduledDate }),
      updatedAt: new Date(),
    })
    .where(eq(housekeepingTasks.id, task.id))
    .returning()
  return updated
}

export async function updateHousekeepingTask(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(updateTaskSchema, rawInput)
  const [task] = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.id, input.taskId))
  if (!task) throw new NotFoundError()

  if (
    input.status === 'done' ||
    (task.status === 'done' && input.status !== undefined) ||
    input.assignedTo !== undefined
  ) {
    assertCan(ctx, 'housekeeping', task.facilityId)
  } else {
    assertCanAccessHousekeeping(ctx, task.facilityId)
  }
  await assertValidAssignee(db, input.assignedTo)

  const patch: Partial<typeof housekeepingTasks.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (input.status !== undefined) {
    patch.status = input.status
    if (input.status === 'done') {
      patch.completedBy = ctx.userId
      patch.completedAt = new Date()
    } else {
      patch.completedBy = null
      patch.completedAt = null
    }
  }
  if (input.assignedTo !== undefined) patch.assignedTo = input.assignedTo
  if (input.note !== undefined) patch.note = input.note
  if (input.guestNotified !== undefined) {
    patch.guestNotifiedAt = input.guestNotified ? new Date() : null
    patch.guestNotifiedBy = input.guestNotified ? ctx.userId : null
  }

  const [updated] = await db.update(housekeepingTasks).set(patch).where(eq(housekeepingTasks.id, task.id)).returning()
  return updated
}

export async function deleteHousekeepingTask(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(deleteTaskSchema, rawInput)
  const [task] = await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.id, input.taskId))
  if (!task) throw new NotFoundError()
  assertCan(ctx, 'housekeeping', task.facilityId)
  assertCanDelete(ctx, 'housekeeping', task.facilityId)

  await db.transaction(async (tx) => {
    await tx.delete(housekeepingTasks).where(eq(housekeepingTasks.id, task.id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'housekeeping_task',
      entityId: task.id,
      facilityId: task.facilityId,
      summary: `Xoá lượt dọn ngày ${task.scheduledDate}`,
    })
  })
}

export type ActiveStayForHousekeeping = {
  id: string
  facilityId: string | null
  facilityName: string | null
  roomId: string | null
  roomCode: string | null
  checkInDate: string | null
  checkOutDate: string | null
  guestName: string
  guestContact: string
  existingCleaningDates: string[]
}

export async function listActiveStaysForHousekeeping(db: DB, ctx: AccessContext): Promise<ActiveStayForHousekeeping[]> {
  if (!canView(ctx, 'housekeeping') && !canView(ctx, 'tenants') && !canView(ctx, 'short_term_cash')) {
    throw new ForbiddenError()
  }
  const scope = facilityScope(ctx)

  const scopeCond =
    scope === 'all'
      ? undefined
      : scope.length === 0
        ? isNull(shortTermStays.facilityId)
        : or(isNull(shortTermStays.facilityId), inArray(shortTermStays.facilityId, scope))

  const stays = await db
    .select({
      id: shortTermStays.id,
      facilityId: shortTermStays.facilityId,
      facilityName: facilities.name,
      roomId: shortTermStays.roomId,
      roomCode: rooms.code,
      checkInDate: shortTermStays.checkInDate,
      checkOutDate: shortTermStays.checkOutDate,
      contactHandle: shortTermStays.contactHandle,
    })
    .from(shortTermStays)
    .leftJoin(facilities, eq(facilities.id, shortTermStays.facilityId))
    .leftJoin(rooms, eq(rooms.id, shortTermStays.roomId))
    .where(and(eq(shortTermStays.status, 'checked_in'), scopeCond))
    .orderBy(desc(shortTermStays.createdAt))

  if (stays.length === 0) return []
  const stayIds = stays.map((s) => s.id)

  const [guests, tasks] = await Promise.all([
    db
      .select({
        stayId: shortTermGuests.stayId,
        fullName: shortTermGuests.fullName,
        phone: shortTermGuests.phone,
        isPrimary: shortTermGuests.isPrimary,
        createdAt: shortTermGuests.createdAt,
      })
      .from(shortTermGuests)
      .where(inArray(shortTermGuests.stayId, stayIds))
      .orderBy(desc(shortTermGuests.isPrimary), asc(shortTermGuests.createdAt)),
    db
      .select({ stayId: housekeepingTasks.stayId, scheduledDate: housekeepingTasks.scheduledDate })
      .from(housekeepingTasks)
      .where(inArray(housekeepingTasks.stayId, stayIds)),
  ])

  const guestByStay = new Map<string, { fullName: string; phone: string }>()
  for (const g of guests) {
    if (!guestByStay.has(g.stayId)) guestByStay.set(g.stayId, { fullName: g.fullName, phone: g.phone })
  }

  const datesByStay = new Map<string, string[]>()
  for (const t of tasks) {
    if (!t.stayId) continue
    const arr = datesByStay.get(t.stayId) ?? []
    arr.push(t.scheduledDate)
    datesByStay.set(t.stayId, arr)
  }

  return stays
    .map((s) => {
      const g = guestByStay.get(s.id)
      return {
        id: s.id,
        facilityId: s.facilityId,
        facilityName: s.facilityName ?? null,
        roomId: s.roomId,
        roomCode: s.roomCode ?? null,
        checkInDate: s.checkInDate,
        checkOutDate: s.checkOutDate,
        guestName: g?.fullName ?? '—',
        guestContact: s.contactHandle || g?.phone || '',
        existingCleaningDates: datesByStay.get(s.id) ?? [],
      }
    })
    .sort((a, b) => a.guestName.localeCompare(b.guestName, 'vi'))
}

export async function generateAutoHousekeepingTasks(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(generateAutoTasksSchema, rawInput)
  await assertValidAssignee(db, input.assignedTo)

  let facilityId: string
  let roomId: string
  let roomCode: string
  let stayId: string | null = input.stayId ?? null
  let checkInDate: string
  let checkOutDate: string

  if (stayId) {
    const [stay] = await db
      .select({
        id: shortTermStays.id,
        facilityId: shortTermStays.facilityId,
        roomId: shortTermStays.roomId,
        checkInDate: shortTermStays.checkInDate,
        checkOutDate: shortTermStays.checkOutDate,
        status: shortTermStays.status,
      })
      .from(shortTermStays)
      .where(eq(shortTermStays.id, stayId))

    if (!stay) throw new NotFoundError()
    if (stay.status !== 'checked_in') {
      throw new ValidationError('Chỉ tạo lịch dọn tự động cho khách đang hoạt động')
    }

    const resolvedFacilityId = input.facilityId ?? stay.facilityId
    const resolvedRoomId = input.roomId ?? stay.roomId
    const resolvedCheckIn = input.checkInDate ?? stay.checkInDate
    const resolvedCheckOut = input.checkOutDate ?? stay.checkOutDate
    if (!resolvedFacilityId || !resolvedRoomId || !resolvedCheckIn || !resolvedCheckOut) {
      throw new ValidationError('Chọn cơ sở, phòng và ngày nhận/trả để tạo lịch dọn')
    }
    assertCan(ctx, 'housekeeping', resolvedFacilityId)
    const [room] = await db
      .select({ id: rooms.id, code: rooms.code })
      .from(rooms)
      .where(and(eq(rooms.id, resolvedRoomId), eq(rooms.facilityId, resolvedFacilityId)))
    if (!room) throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không hợp lệ' })

    facilityId = resolvedFacilityId
    roomId = resolvedRoomId
    roomCode = room.code
    checkInDate = resolvedCheckIn
    checkOutDate = resolvedCheckOut
    if (checkOutDate <= checkInDate) {
      throw new ValidationError('Ngày kết thúc phải sau ngày bắt đầu', { checkOutDate: 'Ngày kết thúc không hợp lệ' })
    }
  } else {
    facilityId = input.facilityId!
    roomId = input.roomId!
    checkInDate = input.checkInDate!
    checkOutDate = input.checkOutDate!
    assertCan(ctx, 'housekeeping', facilityId)
    if (checkOutDate <= checkInDate) {
      throw new ValidationError('Ngày kết thúc phải sau ngày bắt đầu', { checkOutDate: 'Ngày kết thúc không hợp lệ' })
    }
    const [room] = await db
      .select({ id: rooms.id, code: rooms.code })
      .from(rooms)
      .where(and(eq(rooms.id, roomId), eq(rooms.facilityId, facilityId)))
    if (!room) throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không hợp lệ' })
    roomCode = room.code

    if (!input.tenantId) stayId = await legacyStayAt(db, room.id, checkInDate, checkOutDate)
  }
  await assertPickedCustomer(db, ctx, input.tenantId)
  const tenantId = input.tenantId ?? null

  // Lịch đã có: theo lượt ở cũ, hoặc theo đúng khách và phòng trong khoảng ngày đang tạo (tạo lại không trùng).
  const sameVisit = stayId
    ? eq(housekeepingTasks.stayId, stayId)
    : tenantId
      ? and(
          eq(housekeepingTasks.tenantId, tenantId),
          eq(housekeepingTasks.roomId, roomId),
          gt(housekeepingTasks.scheduledDate, checkInDate),
          lt(housekeepingTasks.scheduledDate, checkOutDate),
        )
      : null
  const existing = sameVisit
    ? await db.select({ scheduledDate: housekeepingTasks.scheduledDate }).from(housekeepingTasks).where(sameVisit)
    : []

  const dates =
    existing.length > 0
      ? generateExtensionCleaningDates(
          existing.map((t) => t.scheduledDate),
          checkInDate,
          checkOutDate,
        )
      : generateInitialCleaningDates(checkInDate, checkOutDate)

  if (dates.length === 0) {
    throw new ValidationError('Không có ngày dọn mới nào cần tạo (đã đủ lịch hoặc thời gian ở ≤ 4 ngày)')
  }

  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(housekeepingTasks)
      .values(
        dates.map((d) => ({
          facilityId,
          roomId,
          stayId,
          tenantId,
          scheduledDate: d,
          source: 'auto' as const,
          status: 'pending' as const,
          assignedTo: input.assignedTo ?? null,
          note: input.note,
        })),
      )
      .returning()

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'housekeeping_task',
      entityId: stayId ?? roomId,
      facilityId,
      summary: `Tạo ${inserted.length} lượt dọn tự động (4 ngày) cho phòng ${roomCode}`,
    })
    return inserted
  })
}

export type CustomerCleaningVisit = {
  id: string
  facilityName: string
  roomCode: string
  scheduledDate: string
  status: HousekeepingStatus
}

/** Các buổi dọn gắn tên một khách, mới nhất trước, trong phạm vi cơ sở người xem; không có quyền thì rỗng. */
export async function listCustomerCleaningVisits(
  db: DB,
  ctx: AccessContext,
  tenantId: string,
): Promise<CustomerCleaningVisit[]> {
  if (!canView(ctx, 'housekeeping') && !canView(ctx, 'tenants')) return []
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []
  return db
    .select({
      id: housekeepingTasks.id,
      facilityName: facilities.name,
      roomCode: rooms.code,
      scheduledDate: housekeepingTasks.scheduledDate,
      status: housekeepingTasks.status,
    })
    .from(housekeepingTasks)
    .innerJoin(facilities, eq(facilities.id, housekeepingTasks.facilityId))
    .innerJoin(rooms, eq(rooms.id, housekeepingTasks.roomId))
    .where(
      and(
        eq(housekeepingTasks.tenantId, tenantId),
        scope === 'all' ? undefined : inArray(housekeepingTasks.facilityId, scope),
      ),
    )
    .orderBy(desc(housekeepingTasks.scheduledDate))
    .limit(10)
}
