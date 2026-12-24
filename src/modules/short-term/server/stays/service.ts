import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm'
import { z } from 'zod'
import {
  facilities,
  files,
  housekeepingTasks,
  rooms,
  shortTermGuests,
  shortTermStays,
  tenants,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  canView,
  facilityScope,
  ForbiddenError,
  type AccessContext,
  assertCanView,
  assertCanOnRecord,
  assertCanDeleteOnRecord,
} from '@/domain/access'
import { normalizePhone } from '@/domain/phone'
import { todayVN } from '@/domain/dates'
import { NotFoundError, ValidationError } from '@/domain/errors'
import { recordAudit, registerOwnerResolver } from '@/modules/platform'
import {
  closeReviewsForSource,
  fillBlankCustomerFields,
  PENDING_VERIFICATION_MESSAGE,
  resolveCustomer,
  defaultHomeFacility,
} from '@/modules/tenants'
import {
  cancelStaySchema,
  changeStayRoomSchema,
  checkoutStaySchema,
  createStaySchema,
  guestInputSchema,
  deleteStaySchema,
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
  facilityId: string | null
  facilityName: string | null
  roomId: string | null
  roomCode: string | null
  checkInDate: string | null
  checkOutDate: string | null
  status: 'checked_in' | 'checked_out' | 'cancelled'
  contactChannel: string
  contactHandle: string
  primaryGuestName: string
  guestCount: number
  /** Tên những người đi cùng (không gồm người chính), để tìm theo người đi cùng. */
  companionNames: string[]
  note: string
}

type GuestInput = z.output<typeof guestInputSchema>
type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]

type GuestRow = typeof shortTermGuests.$inferSelect

/**
 * Nối một dòng người ở đã lưu vào hồ sơ khách chung: chọn theo mã khách hoặc tìm/tạo theo giấy tờ.
 * Hồ sơ ngoài phạm vi hoặc chưa đủ căn cứ: dòng giữ dữ liệu người nhập, chuyển trạng thái chờ, không gắn mã.
 * Một khách chỉ vào một lượt một lần: trùng thì báo đúng dòng (`field`).
 */
async function linkGuestRow(
  tx: Tx,
  ctx: AccessContext,
  stay: { id: string; facilityId: string | null },
  row: GuestRow,
  g: GuestInput,
  field: string,
): Promise<'linked' | 'pending'> {
  const phone = g.phone && normalizePhone(g.phone) ? g.phone : ''
  const resolved = await resolveCustomer(tx, ctx, {
    purpose: 'stay',
    facilityId: stay.facilityId,
    pickId: g.tenantId,
    source: { id: row.id, stayId: stay.id },
    draft: g.tenantId
      ? undefined
      : {
          fullName: g.fullName,
          nationality: g.nationality,
          phone,
          email: g.email,
          idType: g.idType,
          idNumber: g.idNumber,
          isVisaFree: g.isVisaFree,
          visaExpiry: g.visaExpiry,
        },
  })
  if (resolved.status === 'pending') {
    await tx.update(shortTermGuests).set({ tenantId: null, linkState: 'pending' }).where(eq(shortTermGuests.id, row.id))
    return 'pending'
  }
  const [dup] = await tx
    .select({ id: shortTermGuests.id })
    .from(shortTermGuests)
    .where(
      and(
        eq(shortTermGuests.stayId, stay.id),
        eq(shortTermGuests.tenantId, resolved.tenantId),
        ne(shortTermGuests.id, row.id),
      ),
    )
  if (dup) throw new ValidationError('Khách này đã có trong lượt', { [field]: 'Khách này đã có trong lượt' })
  await tx
    .update(shortTermGuests)
    .set({ tenantId: resolved.tenantId, linkState: 'normal' })
    .where(eq(shortTermGuests.id, row.id))
  await closeReviewsForSource(tx, row.id, 'linked', 'Tự nối sau khi nhập lại thông tin')
  if (!resolved.created) await fillGuestBlanks(tx, ctx, stay.facilityId, resolved.tenantId, g)
  return 'linked'
}

/** Điền chỗ trống của hồ sơ từ thông tin vừa nhập; hồ sơ ngoài quyền của người nhập thì bỏ qua, không làm hỏng check-in. */
async function fillGuestBlanks(tx: Tx, ctx: AccessContext, facilityId: string | null, tenantId: string, g: GuestInput) {
  try {
    await fillBlankCustomerFields(
      tx,
      ctx,
      tenantId,
      {
        nationality: g.nationality,
        phone: g.phone && normalizePhone(g.phone) ? g.phone : undefined,
        email: g.email,
        isVisaFree: g.isVisaFree,
        visaExpiry: g.isVisaFree ? undefined : g.visaExpiry,
      },
      { purpose: 'stay', facilityId },
    )
  } catch (e) {
    if (!(e instanceof NotFoundError) && !(e instanceof ForbiddenError)) throw e
  }
}

export async function listShortTermStays(db: DB, ctx: AccessContext, rawFilter?: unknown) {
  assertCanView(ctx, 'tenants')
  const filter = parseWithValidation(stayListFilterSchema, rawFilter)
  const scope = facilityScope(ctx)
  if (filter?.facilityId) assertCanView(ctx, 'tenants', filter.facilityId)

  const scopeCond =
    scope === 'all'
      ? undefined
      : scope.length === 0
        ? isNull(shortTermStays.facilityId)
        : or(isNull(shortTermStays.facilityId), inArray(shortTermStays.facilityId, scope))

  const conds = [
    scopeCond,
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
    .leftJoin(facilities, eq(facilities.id, shortTermStays.facilityId))
    .leftJoin(rooms, eq(rooms.id, shortTermStays.roomId))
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

  const byStay = new Map<string, { primary: string; count: number; companions: string[] }>()
  for (const g of guests) {
    const cur = byStay.get(g.stayId)
    if (!cur) byStay.set(g.stayId, { primary: g.fullName, count: 1, companions: [] })
    else {
      cur.count += 1
      cur.companions.push(g.fullName)
    }
  }

  return rows.map((r): ShortTermStayListItem => {
    const g = byStay.get(r.id)
    return {
      id: r.id,
      facilityId: r.facilityId,
      facilityName: r.facilityName ?? null,
      roomId: r.roomId,
      roomCode: r.roomCode ?? null,
      checkInDate: r.checkInDate,
      checkOutDate: r.checkOutDate,
      status: r.status,
      contactChannel: r.contactChannel,
      contactHandle: r.contactHandle,
      primaryGuestName: g?.primary ?? '—',
      guestCount: g?.count ?? 0,
      companionNames: g?.companions ?? [],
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
    .leftJoin(facilities, eq(facilities.id, shortTermStays.facilityId))
    .leftJoin(rooms, eq(rooms.id, shortTermStays.roomId))
    .where(eq(shortTermStays.id, stayId))

  if (!stay) throw new NotFoundError()
  assertCanView(ctx, 'tenants', stay.facilityId ?? undefined)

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
              isNull(files.deletionRequestedAt),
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

  // Người đã nối hồ sơ chung: giá trị hiện hành đọc từ hồ sơ theo quyền người xem.
  // Có quyền Khách hàng tại cơ sở nhà của hồ sơ thì đủ các trường; không thì chỉ tên và quốc tịch, còn lại là bản ghi lúc ở.
  const linkedIds = [...new Set(guests.map((g) => g.tenantId).filter((id): id is string => id !== null))]
  const profiles = new Map(
    (linkedIds.length > 0 ? await db.select().from(tenants).where(inArray(tenants.id, linkedIds)) : []).map((t) => [
      t.id,
      t,
    ]),
  )
  return {
    stay,
    guests: guests.map((g) => {
      const p = g.tenantId ? profiles.get(g.tenantId) : undefined
      const fullAccess = p ? canView(ctx, 'tenants', p.homeFacilityId ?? undefined) : false
      const minimal = p
        ? { fullName: p.fullName ?? p.companyName ?? g.fullName, nationality: p.nationality ?? g.nationality }
        : {}
      const full =
        p && fullAccess
          ? {
              phone: p.phone ?? g.phone,
              email: p.email ?? g.email,
              idNumber: p.passportNumber ?? p.idNumber ?? g.idNumber,
              isVisaFree: p.isVisaFree,
              visaExpiry: p.visaExpiry ?? g.visaExpiry,
            }
          : {}
      return {
        ...g,
        ...minimal,
        ...full,
        profileStatus: p?.profileStatus ?? null,
        // Mở được hồ sơ chỉ khi đã nối hồ sơ xác nhận và người xem có quyền Khách hàng tại cơ sở nhà của hồ sơ (R14)
        profileId: p && fullAccess ? p.id : null,
        files: filesByGuest.get(g.id) ?? [],
      }
    }),
    tasks,
  }
}

/** Cơ sở mặc định của lượt chưa nêu cơ sở: cơ sở đầu tiên (theo mã) người dùng được ghi; `null` nếu họ làm ở tất cả cơ sở. */
function defaultStayFacility(ctx: AccessContext): string | null {
  return defaultHomeFacility(ctx, null)
}

export async function createShortTermStay(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(createStaySchema, rawInput)
  assertCan(ctx, 'tenants', input.facilityId ?? undefined)

  let resolvedFacilityId: string | null = input.facilityId ?? null
  let roomCode: string | null = null
  if (input.roomId) {
    const [room] = await db
      .select({ id: rooms.id, facilityId: rooms.facilityId, code: rooms.code })
      .from(rooms)
      .where(
        resolvedFacilityId
          ? and(eq(rooms.id, input.roomId), eq(rooms.facilityId, resolvedFacilityId))
          : eq(rooms.id, input.roomId),
      )
    if (!room) throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không hợp lệ' })
    if (!resolvedFacilityId) {
      resolvedFacilityId = room.facilityId
      assertCan(ctx, 'tenants', resolvedFacilityId)
    }
    roomCode = room.code
  }
  // Lượt chưa chọn cơ sở và chưa xếp phòng: người chỉ làm ở một số cơ sở thì lượt thuộc cơ sở họ được ghi (cần để nối mã
  // khách); người xem được tất cả cơ sở giữ lượt chưa gán cơ sở
  if (!resolvedFacilityId) resolvedFacilityId = defaultStayFacility(ctx)

  return db.transaction(async (tx) => {
    const [stay] = await tx
      .insert(shortTermStays)
      .values({
        facilityId: resolvedFacilityId,
        roomId: input.roomId ?? null,
        checkInDate: input.checkInDate ?? null,
        checkOutDate: input.checkOutDate ?? null,
        contactChannel: input.contactChannel,
        contactHandle: input.contactHandle,
        note: input.note,
        createdBy: ctx.userId,
      })
      .returning()

    const hasPrimary = input.guests.some((g) => g.isPrimary)
    let insertedGuests = await tx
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
    let pending = 0
    // Mọi lượt mới luôn nối mã khách: đủ giấy tờ thì tìm hoặc tạo hồ sơ, chưa đủ thì tạo hồ sơ tối thiểu cần bổ sung
    {
      const fresh: GuestRow[] = []
      for (const [idx, row] of insertedGuests.entries()) {
        const state = await linkGuestRow(tx, ctx, stay, row, input.guests[idx], `guests.${idx}.idNumber`)
        if (state === 'pending') pending++
        fresh.push((await tx.select().from(shortTermGuests).where(eq(shortTermGuests.id, row.id)))[0])
      }
      insertedGuests = fresh
    }

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: resolvedFacilityId ?? undefined,
      summary: roomCode
        ? `Check-in ngắn hạn phòng ${roomCode} (${insertedGuests[0]?.fullName ?? ''})`
        : `Tạo lượt ở ngắn hạn (${insertedGuests[0]?.fullName ?? ''})`,
    })

    return { ...stay, guests: insertedGuests, verificationMessage: pending > 0 ? PENDING_VERIFICATION_MESSAGE : null }
  })
}

export async function updateShortTermStayDates(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(updateStayDatesSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')

  const newCheckIn = input.checkInDate ?? stay.checkInDate
  if (newCheckIn && input.checkOutDate <= newCheckIn) {
    throw new ValidationError('Ngày trả phòng phải sau ngày nhận phòng', {
      checkOutDate: 'Ngày trả phòng không hợp lệ',
    })
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(shortTermStays)
      .set({
        checkInDate: newCheckIn,
        checkOutDate: input.checkOutDate,
        updatedAt: new Date(),
      })
      .where(eq(shortTermStays.id, stay.id))
      .returning()

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: stay.facilityId ?? undefined,
      summary: `Cập nhật ngày lưu trú ${newCheckIn ?? '—'} → ${input.checkOutDate}`,
    })

    return updated
  })
}

export async function changeShortTermStayRoom(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(changeStayRoomSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')
  if (!stay.facilityId) {
    throw new ValidationError('Hồ sơ chưa gắn cơ sở')
  }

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
      facilityId: stay.facilityId ?? undefined,
      summary: `Đổi sang phòng ${newRoom.code} (${input.pendingTaskAction})`,
    })

    return updated
  })
}

export async function checkoutShortTermStay(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(checkoutStaySchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')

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
      facilityId: stay.facilityId ?? undefined,
      summary: 'Trả phòng ngắn hạn',
    })

    return updated
  })
}

export async function cancelShortTermStay(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(cancelStaySchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')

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
      facilityId: stay.facilityId ?? undefined,
      summary: 'Huỷ lượt lưu trú ngắn hạn',
    })

    return updated
  })
}

export async function updateShortTermStayContact(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(updateStayContactSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')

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
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')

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
    const [current] = input.id
      ? await tx
          .select()
          .from(shortTermGuests)
          .where(and(eq(shortTermGuests.id, input.id), eq(shortTermGuests.stayId, stay.id)))
      : []
    if (input.id && !current) throw new NotFoundError()
    if (current?.tenantId && input.tenantId && current.tenantId !== input.tenantId) {
      throw new ValidationError('Không đổi người của một dòng đã nối, hãy thêm người mới', {
        tenantId: 'Đã nối khách khác',
      })
    }
    if (input.isPrimary) {
      await tx.update(shortTermGuests).set({ isPrimary: false }).where(eq(shortTermGuests.stayId, stay.id))
    }

    let row: GuestRow
    if (current) {
      const [updated] = await tx
        .update(shortTermGuests)
        .set({ ...payload, ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}) })
        .where(eq(shortTermGuests.id, current.id))
        .returning()
      row = updated
    } else {
      const [created] = await tx
        .insert(shortTermGuests)
        .values({ stayId: stay.id, isPrimary: Boolean(input.isPrimary), ...payload })
        .returning()
      row = created
    }

    let pending = false
    if (row.linkState !== 'duplicate_confirmed') {
      if (row.tenantId) await fillGuestBlanks(tx, ctx, stay.facilityId, row.tenantId, input)
      else pending = (await linkGuestRow(tx, ctx, stay, row, input, 'idNumber')) === 'pending'
      row = (await tx.select().from(shortTermGuests).where(eq(shortTermGuests.id, row.id)))[0]
    }

    if (input.isPrimary !== undefined) {
      const rows = await tx.select().from(shortTermGuests).where(eq(shortTermGuests.stayId, stay.id))
      const primaries = rows.filter((r) => r.isPrimary && r.linkState !== 'duplicate_confirmed')
      if (primaries.length !== 1)
        throw new ValidationError('Mỗi lượt cần đúng một người chính', { isPrimary: 'Chọn một người chính' })
    }
    return Object.assign(row, { verificationMessage: pending ? PENDING_VERIFICATION_MESSAGE : null })
  })
}

export async function removeShortTermGuest(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(removeGuestSchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')
  // Hàm này xoá hồ sơ của một khách trong lượt lưu trú nên cần quyền Xoá.
  assertCanDeleteOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')

  const existing = await db
    .select({
      id: shortTermGuests.id,
      isPrimary: shortTermGuests.isPrimary,
      linkState: shortTermGuests.linkState,
      duplicateOf: shortTermGuests.duplicateOfGuestId,
    })
    .from(shortTermGuests)
    .where(eq(shortTermGuests.stayId, stay.id))

  if (existing.filter((g) => g.linkState !== 'duplicate_confirmed').length <= 1) {
    throw new ValidationError('Mỗi lượt lưu trú cần ít nhất 1 khách')
  }
  if (existing.some((g) => g.duplicateOf === input.guestId)) {
    throw new ValidationError('Dòng này đang có dòng trùng phụ thuộc, hãy đối chiếu trước khi gỡ')
  }

  await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(shortTermGuests)
      .where(and(eq(shortTermGuests.id, input.guestId), eq(shortTermGuests.stayId, stay.id)))
      .returning()
    if (deleted.length === 0) throw new NotFoundError()
    await closeReviewsForSource(tx, input.guestId, 'rejected', 'Dòng người ở đã bị gỡ khỏi lượt')

    if (deleted[0].isPrimary) {
      const remaining = existing.find((g) => g.id !== input.guestId && g.linkState !== 'duplicate_confirmed')
      if (remaining) {
        await tx.update(shortTermGuests).set({ isPrimary: true }).where(eq(shortTermGuests.id, remaining.id))
      }
    }
  })
}

export async function deleteShortTermStay(db: DB, ctx: AccessContext, rawInput: unknown) {
  const input = parseWithValidation(deleteStaySchema, rawInput)
  const [stay] = await db.select().from(shortTermStays).where(eq(shortTermStays.id, input.stayId))
  if (!stay) throw new NotFoundError()
  assertCanOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')
  assertCanDeleteOnRecord(ctx, 'tenants', stay.facilityId ?? null, 'all_facilities')

  await db.transaction(async (tx) => {
    await tx.delete(shortTermStays).where(eq(shortTermStays.id, stay.id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'short_term_stay',
      entityId: stay.id,
      facilityId: stay.facilityId ?? undefined,
      summary: 'Xoá lượt ở ngắn hạn',
    })
  })
}
