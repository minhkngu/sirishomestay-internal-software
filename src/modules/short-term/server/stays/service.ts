import { and, asc, desc, eq, gte, inArray, isNotNull } from 'drizzle-orm'
import { z } from 'zod'
import { facilities, files, housekeepingTasks, rooms, shortTermGuests, shortTermStays, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, facilityScope, type AccessContext } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { NotFoundError, ValidationError } from '@/domain/errors'
import { recordAudit, registerOwnerResolver } from '@/modules/platform'
import { generateExtensionCleaningDates, generateInitialCleaningDates } from '../../domain/housekeeping-schedule'
import {
  cancelStaySchema,
  changeStayRoomSchema,
  checkoutStaySchema,
  createStaySchema,
  parseWithValidation,
  removeGuestSchema,
  stayListFilterSchema,
  updateStayContactSchema,
  updateStayDatesSchema,
  upsertGuestSchema,
} from './schemas'

registerOwnerResolver('short_term_guest_document', async (db, guestId) => {
  const [row] = await db
    .select({ facilityId: shortTermStays.facilityId })
    .from(shortTermGuests)
    .innerJoin(shortTermStays, eq(shortTermStays.id, shortTermGuests.stayId))
    .where(eq(shortTermGuests.id, guestId))
  if (!row) throw new NotFoundError()
  return { facilityId: row.facilityId }
})

export type ShortTermStayListItem = {
  id: string
  facilityId: string
  facilityName: string
  roomId: string
  roomCode: string
  checkInDate: string
  checkOutDate: string
  status: 'checked_in' | 'checked_out' | 'cancelled'
  contactChannel: string
  contactHandle: string
  primaryGuestName: string
  guestCount: number
  note: string
}

export async function listShortTermStays(db: DB, ctx: AccessContext, rawFilter?: unknown) {
  assertCan(ctx, 'short_term_guests')
  const filter = parseWithValidation(stayListFilterSchema, rawFilter)
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []
  if (filter?.facilityId) assertCan(ctx, 'short_term_guests', filter.facilityId)

  const conds = [
    scope === 'all' ? undefined : inArray(shortTermStays.facilityId, scope),
    filter?.facilityId ? eq(shortTermStays.facilityId, filter.facilityId) : undefined,
    filter?.status ? eq(shortTermStays.status, filter.status) : undefined,
  ].filter(Boolean)

  const rows = await db
    .select({
      id: shortTermStays.id,
      facilityId: shortTermStays.facilityId,
      facilityName: facilities.name,
      roomId: shortTermStays.roomId,
      roomCode: rooms.code,
      checkInDate: shortTermStays.checkInDate,
      checkOutDate: shortTermStays.checkOutDate,
      status: shortTermStays.status,
      contactChannel: shortTermStays.contactChannel,
      contactHandle: shortTermStays.contactHandle,
      note: shortTermStays.note,
      createdAt: shortTermStays.createdAt,
    })
    .from(shortTermStays)
    .innerJoin(facilities, eq(facilities.id, shortTermStays.facilityId))
    .innerJoin(rooms, eq(rooms.id, shortTermStays.roomId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(shortTermStays.createdAt))

  if (rows.length === 0) return []

  const guests = await db
    .select({
      stayId: shortTermGuests.stayId,
      fullName: shortTermGuests.fullName,
      isPrimary: shortTermGuests.isPrimary,
      createdAt: shortTermGuests.createdAt,
    })
    .from(shortTermGuests)
    .where(
      inArray(
        shortTermGuests.stayId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(desc(shortTermGuests.isPrimary), asc(shortTermGuests.createdAt))

  const byStay = new Map<string, { primary: string; count: number }>()
  for (const g of guests) {
    const cur = byStay.get(g.stayId)
    if (!cur) byStay.set(g.stayId, { primary: g.fullName, count: 1 })
    else cur.count += 1
  }

  return rows.map((r): ShortTermStayListItem => {
    const g = byStay.get(r.id)
    return {
      id: r.id,
      facilityId: r.facilityId,
      facilityName: r.facilityName,
      roomId: r.roomId,
      roomCode: r.roomCode,
      checkInDate: r.checkInDate,
      checkOutDate: r.checkOutDate,
      status: r.status,
      contactChannel: r.contactChannel,
      contactHandle: r.contactHandle,
      primaryGuestName: g?.primary ?? '—',
      guestCount: g?.count ?? 0,
      note: r.note,
    }
  })
}

export async function getShortTermStayDetail(db: DB, ctx: AccessContext, stayId: string) {
  if (!z.string().uuid().safeParse(stayId).success) throw new NotFoundError()
  const [stay] = await db
    .select({
      id: shortTermStays.id,
      facilityId: shortTermStays.facilityId,
      facilityName: facilities.name,
      roomId: shortTermStays.roomId,
      roomCode: rooms.code,
      checkInDate: shortTermStays.checkInDate,
      checkOutDate: shortTermStays.checkOutDate,
      status: shortTermStays.status,
      contactChannel: shortTermStays.contactChannel,
      contactHandle: shortTermStays.contactHandle,
      note: shortTermStays.note,
      checkedOutAt: shortTermStays.checkedOutAt,
      createdAt: shortTermStays.createdAt,
    })
    .from(shortTermStays)
    .innerJoin(facilities, eq(facilities.id, shortTermStays.facilityId))
    .innerJoin(rooms, eq(rooms.id, shortTermStays.roomId))
    .where(eq(shortTermStays.id, stayId))

  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  const guests = await db
    .select()
    .from(shortTermGuests)
    .where(eq(shortTermGuests.stayId, stayId))
    .orderBy(desc(shortTermGuests.isPrimary), asc(shortTermGuests.createdAt))

  const guestIds = guests.map((g) => g.id)
  const docFiles =
    guestIds.length > 0
      ? await db
          .select({
            id: files.id,
            ownerId: files.ownerId,
            name: files.name,
            meta: files.meta,
            createdAt: files.createdAt,
          })
          .from(files)
          .where(
            and(
              eq(files.ownerType, 'short_term_guest_document'),
              inArray(files.ownerId, guestIds),
              isNotNull(files.confirmedAt),
            ),
          )
      : []

  const tasks = await db
    .select({
      id: housekeepingTasks.id,
      roomId: housekeepingTasks.roomId,
      roomCode: rooms.code,
      scheduledDate: housekeepingTasks.scheduledDate,
      source: housekeepingTasks.source,
      status: housekeepingTasks.status,
      assignedTo: housekeepingTasks.assignedTo,
      assignedName: userProfiles.fullName,
      note: housekeepingTasks.note,
    })
    .from(housekeepingTasks)
    .innerJoin(rooms, eq(rooms.id, housekeepingTasks.roomId))
    .leftJoin(userProfiles, eq(userProfiles.id, housekeepingTasks.assignedTo))
    .where(eq(housekeepingTasks.stayId, stayId))
    .orderBy(asc(housekeepingTasks.scheduledDate), asc(housekeepingTasks.sortOrder))

  const filesByGuest = new Map<string, typeof docFiles>()
  for (const f of docFiles) {
    const arr = filesByGuest.get(f.ownerId) ?? []
    arr.push(f)
    filesByGuest.set(f.ownerId, arr)
  }

  return {
    stay,
    guests: guests.map((g) => ({ ...g, files: filesByGuest.get(g.id) ?? [] })),
    tasks,
  }
}

export async function createShortTermStay(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(createStaySchema, rawInput)
  assertCan(ctx, 'short_term_guests', input.facilityId)

  const [room] = await db
    .select({ id: rooms.id, facilityId: rooms.facilityId, code: rooms.code })
    .from(rooms)
    .where(and(eq(rooms.id, input.roomId), eq(rooms.facilityId, input.facilityId)))
  if (!room) throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không hợp lệ' })

  return db.transaction(async (tx) => {
    const [stay] = await tx
      .insert(shortTermStays)
      .values({
        facilityId: input.facilityId,
        roomId: input.roomId,
        checkInDate: input.checkInDate,
        checkOutDate: input.checkOutDate,
        contactChannel: input.contactChannel,
        contactHandle: input.contactHandle,
        note: input.note,
        createdBy: ctx.userId,
      })
      .returning()

    const hasPrimary = input.guests.some((g) => g.isPrimary)
    const insertedGuests = await tx
      .insert(shortTermGuests)
      .values(
        input.guests.map((g, idx) => ({
          stayId: stay.id,
          isPrimary: hasPrimary ? Boolean(g.isPrimary) : idx === 0,
          fullName: g.fullName,
          nationality: g.nationality,
          phone: g.phone,
          email: g.email,
          idType: g.idType,
          idNumber: g.idNumber,
          isVisaFree: g.isVisaFree,
          visaExpiry: g.isVisaFree ? null : g.visaExpiry,
          note: g.note,
        })),
      )
      .returning()

    const dates = generateInitialCleaningDates(input.checkInDate, input.checkOutDate)
    if (dates.length > 0) {
      await tx.insert(housekeepingTasks).values(
        dates.map((d) => ({
          facilityId: input.facilityId,
          roomId: input.roomId,
          stayId: stay.id,
          scheduledDate: d,
          source: 'auto' as const,
          status: 'pending' as const,
        })),
      )
    }

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: input.facilityId,
      summary: `Check-in ngắn hạn phòng ${room.code} (${insertedGuests[0]?.fullName ?? ''})`,
    })

    return { ...stay, guests: insertedGuests }
  })
}

export async function updateShortTermStayDates(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(updateStayDatesSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  const newCheckIn = input.checkInDate ?? stay.checkInDate
  if (input.checkOutDate <= newCheckIn) {
    throw new ValidationError('Ngày trả phòng phải sau ngày nhận phòng', {
      checkOutDate: 'Ngày trả phòng không hợp lệ',
    })
  }

  return db.transaction(async (tx) => {
    const existingTasks = await tx.select().from(housekeepingTasks).where(eq(housekeepingTasks.stayId, stay.id))

    const [updated] = await tx
      .update(shortTermStays)
      .set({
        checkInDate: newCheckIn,
        checkOutDate: input.checkOutDate,
        updatedAt: new Date(),
      })
      .where(eq(shortTermStays.id, stay.id))
      .returning()

    if (input.checkOutDate > stay.checkOutDate) {
      const nextDates = generateExtensionCleaningDates(
        existingTasks.map((t) => t.scheduledDate),
        newCheckIn,
        input.checkOutDate,
      )
      if (nextDates.length > 0) {
        await tx.insert(housekeepingTasks).values(
          nextDates.map((d) => ({
            facilityId: stay.facilityId,
            roomId: stay.roomId,
            stayId: stay.id,
            scheduledDate: d,
            source: 'auto' as const,
            status: 'pending' as const,
          })),
        )
      }
    } else if (input.checkOutDate < stay.checkOutDate) {
      await tx
        .delete(housekeepingTasks)
        .where(
          and(
            eq(housekeepingTasks.stayId, stay.id),
            eq(housekeepingTasks.source, 'auto'),
            eq(housekeepingTasks.status, 'pending'),
            gte(housekeepingTasks.scheduledDate, input.checkOutDate),
          ),
        )
    }

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: stay.facilityId,
      summary: `Cập nhật ngày lưu trú ${newCheckIn} → ${input.checkOutDate}`,
    })

    return updated
  })
}

export async function changeShortTermStayRoom(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(changeStayRoomSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  const [newRoom] = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.id, input.newRoomId), eq(rooms.facilityId, stay.facilityId)))
  if (!newRoom) throw new ValidationError('Phòng mới không thuộc cơ sở hiện tại', { newRoomId: 'Phòng không hợp lệ' })

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(shortTermStays)
      .set({ roomId: newRoom.id, updatedAt: new Date() })
      .where(eq(shortTermStays.id, stay.id))
      .returning()

    if (input.pendingTaskAction === 'move') {
      await tx
        .update(housekeepingTasks)
        .set({ roomId: newRoom.id, updatedAt: new Date() })
        .where(and(eq(housekeepingTasks.stayId, stay.id), eq(housekeepingTasks.status, 'pending')))
    } else if (input.pendingTaskAction === 'delete') {
      await tx
        .delete(housekeepingTasks)
        .where(and(eq(housekeepingTasks.stayId, stay.id), eq(housekeepingTasks.status, 'pending')))
    }

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: stay.facilityId,
      summary: `Đổi sang phòng ${newRoom.code} (${input.pendingTaskAction})`,
    })

    return updated
  })
}

export async function checkoutShortTermStay(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(checkoutStaySchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  const effectiveDate = input.effectiveDate ?? todayVN()
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(shortTermStays)
      .set({ status: 'checked_out', checkedOutAt: new Date(), updatedAt: new Date() })
      .where(eq(shortTermStays.id, stay.id))
      .returning()

    await tx
      .delete(housekeepingTasks)
      .where(
        and(
          eq(housekeepingTasks.stayId, stay.id),
          eq(housekeepingTasks.source, 'auto'),
          eq(housekeepingTasks.status, 'pending'),
          gte(housekeepingTasks.scheduledDate, effectiveDate),
        ),
      )

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: stay.facilityId,
      summary: 'Trả phòng ngắn hạn',
    })

    return updated
  })
}

export async function cancelShortTermStay(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(cancelStaySchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(shortTermStays)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(shortTermStays.id, stay.id))
      .returning()

    await tx
      .delete(housekeepingTasks)
      .where(
        and(
          eq(housekeepingTasks.stayId, stay.id),
          eq(housekeepingTasks.source, 'auto'),
          eq(housekeepingTasks.status, 'pending'),
        ),
      )

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: stay.facilityId,
      summary: 'Huỷ lượt lưu trú ngắn hạn',
    })

    return updated
  })
}

export async function updateShortTermStayContact(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(updateStayContactSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  const [updated] = await db
    .update(shortTermStays)
    .set({
      contactChannel: input.contactChannel,
      contactHandle: input.contactHandle,
      note: input.note,
      updatedAt: new Date(),
    })
    .where(eq(shortTermStays.id, stay.id))
    .returning()
  return updated
}

export async function upsertShortTermGuest(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(upsertGuestSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  const payload = {
    fullName: input.fullName,
    nationality: input.nationality,
    phone: input.phone,
    email: input.email,
    idType: input.idType,
    idNumber: input.idNumber,
    isVisaFree: input.isVisaFree,
    visaExpiry: input.isVisaFree ? null : input.visaExpiry,
    note: input.note,
    updatedAt: new Date(),
  }

  return db.transaction(async (tx) => {
    if (input.isPrimary) {
      await tx.update(shortTermGuests).set({ isPrimary: false }).where(eq(shortTermGuests.stayId, stay.id))
    }

    if (input.id) {
      const [updated] = await tx
        .update(shortTermGuests)
        .set({ ...payload, ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}) })
        .where(and(eq(shortTermGuests.id, input.id), eq(shortTermGuests.stayId, stay.id)))
        .returning()
      if (!updated) throw new NotFoundError()
      return updated
    }

    const [created] = await tx
      .insert(shortTermGuests)
      .values({
        stayId: stay.id,
        isPrimary: Boolean(input.isPrimary),
        ...payload,
      })
      .returning()
    return created
  })
}

export async function removeShortTermGuest(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(removeGuestSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCan(ctx, 'short_term_guests', stay.facilityId)

  const existing = await db
    .select({ id: shortTermGuests.id, isPrimary: shortTermGuests.isPrimary })
    .from(shortTermGuests)
    .where(eq(shortTermGuests.stayId, stay.id))

  if (existing.length <= 1) {
    throw new ValidationError('Mỗi lượt lưu trú cần ít nhất 1 khách')
  }

  await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(shortTermGuests)
      .where(and(eq(shortTermGuests.id, input.guestId), eq(shortTermGuests.stayId, stay.id)))
      .returning()
    if (deleted.length === 0) throw new NotFoundError()

    if (deleted[0].isPrimary) {
      const remaining = existing.find((g) => g.id !== input.guestId)
      if (remaining) {
        await tx.update(shortTermGuests).set({ isPrimary: true }).where(eq(shortTermGuests.id, remaining.id))
      }
    }
  })
}
