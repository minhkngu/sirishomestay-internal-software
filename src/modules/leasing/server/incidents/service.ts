import { apportion } from '@/domain/money'
import { and, desc, eq, exists, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import {
  assets,
  expenses,
  facilities,
  incidentLinks,
  incidentMembers,
  incidentPlaces,
  incidents,
  paymentRequests,
  rooms,
  userProfiles,
  hrEmployees,
  shortTermCashTransactions,
} from '@/db'
import type { DB } from '@/db/client'
import { assertCan, can, facilityScope, type AccessContext, assertCanView, canView } from '@/domain/access'
import { todayVN, dayVN, backdated } from '@/domain/dates'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import {
  listContactLinks,
  listContacts,
  registerContactEntityResolver,
  setContactLinks,
  type ContactChipData,
} from '@/modules/contacts'
import { listFiles, recordAudit, registerOwnerResolver } from '@/modules/platform'
import { recordIncidentStatusEvent } from './comments'
import {
  legacyPlace,
  loadPlaces,
  mirrorOf,
  normalizePlaces,
  placesInputSchema,
  writePlaces,
  type IncidentPlace,
} from './places'
import { hasIncidentViewGrant } from './view-grants'
export type { IncidentPlace } from './places'
import {
  addedMembers,
  canManageAsMember,
  MAX_MEMBERS_PER_ROLE,
  noMembers,
  roleIn,
  splitMembers,
  type MemberRole,
  type Members,
  CREATOR_UPLOAD_MS,
} from '@/domain/members'
import {
  assertCandidates,
  incidentCandidates,
  incidentMemberCondition,
  loadIncidentMembers,
  memberNames,
  membersOf,
  writeIncidentMembers,
} from './members'
import { suggestHandlers, type HandlerSuggestion, type PastHandledIncident } from '../../domain/handler-suggestions'

export type Incident = typeof incidents.$inferSelect
/** Người vừa được đưa vào sự cố, trừ người thao tác — để báo tin. */
export type AddedMember = { userId: string; role: MemberRole }
import type { IncidentStatus } from '@/domain/statuses'
export type { IncidentStatus } from '@/domain/statuses'
const locationArea = z.string().trim().max(200, 'Vị trí quá dài')
/** Ngày báo sự cố (YYYY-MM-DD, giờ Việt Nam); bỏ trống là hôm nay. */
const reportedOn = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày báo không hợp lệ')
const assigneeIds = z
  .array(z.uuid())
  .min(1, 'Chọn người thực hiện')
  .max(MAX_MEMBERS_PER_ROLE, `Tối đa ${MAX_MEMBERS_PER_ROLE} người`)
const followerIds = z.array(z.uuid()).max(MAX_MEMBERS_PER_ROLE, `Tối đa ${MAX_MEMBERS_PER_ROLE} người`)
/** Hạn xử lý (YYYY-MM-DD); bỏ trống là không có hạn. */
const dueOn = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Hạn không hợp lệ')
  .or(z.literal(''))
  .nullable()
  .transform((v) => v || null)
  .optional()
const base = {
  title: z.string().trim().min(1, 'Nhập tiêu đề'),
  description: z.string().default(''),
  priority: z.enum(['low', 'normal', 'high']).default('normal'),
  dueOn,
  cost: z.number().int().nonnegative().nullable().optional(),
}
const createSchema = z.object({
  ...base,
  assigneeIds,
  followerIds: followerIds.default([]),
  facilityId: z.uuid().optional(),
  roomId: z.uuid().nullable().optional(),
  /** Vị trí khu chung; bỏ qua khi có phòng. */
  locationArea: locationArea.default(''),
  /** Nhiều vị trí trong cùng toà; có thì thay cho roomId/locationArea. */
  places: placesInputSchema.optional(),
  assetId: z.uuid().nullable().optional(),
  reportedOn: reportedOn.optional(),
  /** Sự cố cũ gắn vào để tham khảo. */
  relatedIds: z.array(z.uuid()).max(10, 'Gắn tối đa 10 sự cố').default([]),
  /** Người xử lý: thợ, nhà cung cấp từ danh bạ Liên hệ. */
  contactIds: z.array(z.uuid()).max(20, 'Tối đa 20 liên hệ').default([]),
})
const updateSchema = z
  .object({
    ...base,
    assigneeIds,
    followerIds,
    facilityId: z.uuid().optional(),
    roomId: z.uuid().nullable().optional(),
    locationArea: locationArea.optional(),
    places: placesInputSchema.optional(),
    assetId: z.uuid().nullable().optional(),
    reportedOn: reportedOn.optional(),
    relatedIds: z.array(z.uuid()).max(10, 'Gắn tối đa 10 sự cố').optional(),
    contactIds: z.array(z.uuid()).max(20, 'Tối đa 20 liên hệ').optional(),
  })
  .partial()
const reportedAt = (day: string, base: Date) => backdated(day, base, 'reportedOn', 'Ngày báo')

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input)
  if (!r.success)
    throw new ValidationError(
      r.error.issues[0].message,
      Object.fromEntries(r.error.issues.map((i) => [String(i.path[0] ?? '_'), i.message])),
    )
  return r.data
}
/** Không có tên trong sự cố (kể cả người báo và admin) thì coi như sự cố không tồn tại. */
async function load(db: Pick<DB, 'select'>, ctx: AccessContext, id: string, view = false): Promise<Incident> {
  const [row] = await db.select().from(incidents).where(eq(incidents.id, id))
  if (!row) throw new NotFoundError()
  if (view && (await hasIncidentViewGrant(db, ctx, id))) return row
  ;(view ? assertCanView : assertCan)(ctx, 'incidents', row.facilityId)
  const members = await membersOf(db, id)
  if (!roleIn(members, ctx.userId)) throw new NotFoundError()
  if (!view && !canManageAsMember(ctx, members)) throw new ForbiddenError()
  return row
}

export async function listIncidents(
  db: DB,
  ctx: AccessContext,
  opts: {
    facilityId?: string
    facilityIds?: string[]
    roomId?: string
    status?: IncidentStatus
    assigneeId?: string
  } = {},
): Promise<Incident[]> {
  assertCanView(ctx, 'incidents', opts.facilityId)
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []
  const conds = [incidentMemberCondition(ctx.userId)]
  if (scope !== 'all') conds.push(inArray(incidents.facilityId, scope))
  if (opts.facilityId) conds.push(eq(incidents.facilityId, opts.facilityId))
  if (opts.facilityIds?.length)
    conds.push(
      inArray(
        incidents.facilityId,
        opts.facilityIds.filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
      ),
    )
  if (opts.roomId)
    conds.push(
      or(
        eq(incidents.roomId, opts.roomId),
        exists(
          db
            .select({ id: incidentPlaces.id })
            .from(incidentPlaces)
            .where(and(eq(incidentPlaces.incidentId, incidents.id), eq(incidentPlaces.roomId, opts.roomId))),
        ),
      )!,
    )
  if (opts.status) conds.push(eq(incidents.status, opts.status))
  if (opts.assigneeId)
    conds.push(
      exists(
        db
          .select({ id: incidentMembers.id })
          .from(incidentMembers)
          .where(
            and(
              eq(incidentMembers.incidentId, incidents.id),
              eq(incidentMembers.userId, opts.assigneeId),
              eq(incidentMembers.role, 'assignee'),
            ),
          ),
      ),
    )
  return db
    .select()
    .from(incidents)
    .where(and(...conds))
    .orderBy(desc(incidents.createdAt))
}
export async function getIncident(db: DB, ctx: AccessContext, id: string) {
  return load(db, ctx, id, true)
}

const linkIds = z.array(z.uuid()).max(10, 'Gắn tối đa 10 sự cố')

/** Thay toàn bộ danh sách sự cố cũ gắn vào `incidentId`; mỗi sự cố gắn phải thuộc phạm vi của người dùng và không phải chính nó. */
async function replaceLinks(
  tx: Pick<DB, 'select' | 'insert' | 'delete'>,
  ctx: AccessContext,
  incidentId: string,
  ids: string[],
) {
  const unique = [...new Set(ids)].filter((id) => id !== incidentId)
  const visible = tx
    .select({ id: incidentMembers.incidentId })
    .from(incidentMembers)
    .where(eq(incidentMembers.userId, ctx.userId))
  if (unique.length) {
    const found = await tx
      .select({ id: incidents.id, facilityId: incidents.facilityId })
      .from(incidents)
      .where(and(inArray(incidents.id, unique), incidentMemberCondition(ctx.userId)))
    if (found.length !== unique.length) throw new NotFoundError()
    for (const f of found) assertCan(ctx, 'incidents', f.facilityId)
  }
  // Sự cố đã gắn mà người này không mở được thì giữ nguyên.
  await tx
    .delete(incidentLinks)
    .where(and(eq(incidentLinks.incidentId, incidentId), inArray(incidentLinks.relatedIncidentId, visible)))
  if (unique.length)
    await tx
      .insert(incidentLinks)
      .values(unique.map((relatedIncidentId) => ({ incidentId, relatedIncidentId })))
      .onConflictDoNothing()
}

/** Gắn lại danh sách sự cố cũ để tham khảo cho một sự cố đã có. */
export async function setIncidentLinks(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<void> {
  const ids = parse(linkIds, input)
  await db.transaction(async (tx) => {
    const row = await load(tx, ctx, id)
    await replaceLinks(tx, ctx, id, ids)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'incident',
      entityId: id,
      facilityId: row.facilityId,
      summary: `Gắn ${ids.length} sự cố cũ vào: ${row.title}`,
    })
  })
}

/** Sự cố cũ đã gắn vào một sự cố (chỉ trả những sự cố người dùng mở được), mới nhất trước. */
export async function listIncidentLinks(db: DB, ctx: AccessContext, id: string) {
  await load(db, ctx, id, true)
  const rows = await db
    .select({
      id: incidents.id,
      title: incidents.title,
      status: incidents.status,
      facilityId: incidents.facilityId,
      roomId: incidents.roomId,
      locationArea: incidents.locationArea,
      createdAt: incidents.createdAt,
    })
    .from(incidentLinks)
    .innerJoin(incidents, eq(incidents.id, incidentLinks.relatedIncidentId))
    .where(and(eq(incidentLinks.incidentId, id), incidentMemberCondition(ctx.userId)))
    .orderBy(desc(incidents.createdAt))
  const scope = facilityScope(ctx)
  return scope === 'all' ? rows : rows.filter((r) => scope.includes(r.facilityId))
}

/** Thông tin đủ để xem nhanh một sự cố trong ô nhỏ bên cạnh (không cần mở trang chi tiết). */
export type IncidentPayment = { id: string; occurredOn: string; amount: number; paidBy: string }

/** Khoản đã trả cho sự cố: chi ở Quỹ tiền mặt, nhân viên ứng trước, và mọi lần chi qua đề nghị chi. */
export async function listIncidentPayments(db: DB, ctx: AccessContext, id: string): Promise<IncidentPayment[]> {
  await load(db, ctx, id, true)
  const rows = await db
    .select({
      id: shortTermCashTransactions.id,
      kind: shortTermCashTransactions.kind,
      occurredOn: shortTermCashTransactions.occurredOn,
      amount: shortTermCashTransactions.amount,
      reimbursedAt: shortTermCashTransactions.reimbursedAt,
      payrollId: shortTermCashTransactions.payrollDisbursementId,
      userName: userProfiles.fullName,
      employeeName: hrEmployees.fullName,
    })
    .from(shortTermCashTransactions)
    .leftJoin(userProfiles, eq(userProfiles.id, shortTermCashTransactions.advancedByUserId))
    .leftJoin(hrEmployees, eq(hrEmployees.id, shortTermCashTransactions.advancedByEmployeeId))
    .where(
      and(
        eq(shortTermCashTransactions.incidentId, id),
        inArray(shortTermCashTransactions.kind, ['cash_out', 'staff_advance']),
      ),
    )
    .orderBy(shortTermCashTransactions.occurredOn, shortTermCashTransactions.createdAt)
  const fromCash = rows.map((r) => ({
    id: r.id,
    occurredOn: r.occurredOn,
    amount: r.amount,
    paidBy:
      r.kind === 'cash_out'
        ? 'Từ Quỹ tiền mặt'
        : `${r.userName ?? r.employeeName ?? 'Nhân viên'} ứng, ${r.reimbursedAt || r.payrollId ? 'đã hoàn' : 'chưa hoàn'}`,
  }))
  return [...fromCash, ...(await requestPayments(db, id))].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
}

/**
 * Các phiếu đề nghị chi đã chi có sự cố này. Đọc thẳng bảng vì `payments` ở tầng trên.
 * Tiền đã qua tài chính thì ai mở được sự cố đều xem được, kể cả phiếu nội bộ.
 * Phiếu chỉ có tổng không chia tiền cho từng khoản nên ghi tổng của phiếu kèm số khoản chung.
 */
async function requestPayments(db: DB, id: string): Promise<IncidentPayment[]> {
  const paid = await db
    .select({
      id: paymentRequests.id,
      code: paymentRequests.code,
      paidAt: paymentRequests.paidAt,
      data: paymentRequests.data,
    })
    .from(paymentRequests)
    .where(
      and(
        eq(paymentRequests.status, 'paid'),
        sql`${paymentRequests.data} -> 'lines' @> ${JSON.stringify([{ type: 'incident', sourceId: id }])}::jsonb`,
      ),
    )
  if (!paid.length) return []
  // Ngày chi do người chi chọn nằm ở Thu chi, không nằm trên phiếu.
  const spent = await db
    .select({ requestId: expenses.paymentRequestId, date: expenses.date })
    .from(expenses)
    .where(
      inArray(
        expenses.paymentRequestId,
        paid.map((r) => r.id),
      ),
    )
  return paid.flatMap((r) => {
    const data = r.data as {
      lumpSum?: number
      surcharge?: number
      lines: { type: string; sourceId: string | null; amount: number }[]
    }
    const lump = data.lumpSum !== undefined && data.lines.length > 1
    return [
      {
        id: r.id,
        occurredOn: spent.find((e) => e.requestId === r.id)?.date ?? dayVN(r.paidAt!),
        amount:
          data.lumpSum !== undefined
            ? data.lumpSum + (data.surcharge ?? 0)
            : apportion(
                data.lines.map((l) => l.amount),
                data.surcharge ?? 0,
              )[data.lines.findIndex((l) => l.type === 'incident' && l.sourceId === id)]!,
        paidBy: `Đề nghị chi ${r.code}${lump ? ` (tổng chung ${data.lines.length} khoản)` : ''}`,
      },
    ]
  })
}

export async function getIncidentPeek(db: DB, ctx: AccessContext, id: string) {
  const inc = await load(db, ctx, id, true)
  const members = await membersOf(db, id)
  const [[fac], [room], [asset], names, photos, people, payments, places, links, contactLinks] = await Promise.all([
    db.select({ name: facilities.name }).from(facilities).where(eq(facilities.id, inc.facilityId)),
    inc.roomId ? db.select({ code: rooms.code }).from(rooms).where(eq(rooms.id, inc.roomId)) : Promise.resolve([]),
    inc.assetId
      ? db.select({ code: assets.code, name: assets.name }).from(assets).where(eq(assets.id, inc.assetId))
      : Promise.resolve([]),
    memberNames(db, [...members.assignee, ...members.follower]),
    listFiles(db, ctx, 'incident_photo', id),
    incidentCandidates(db, inc.facilityId),
    listIncidentPayments(db, ctx, id),
    loadPlaces(db, [id]),
    listIncidentLinks(db, ctx, id),
    listContactLinks(db, 'incident', [id]),
  ])
  return {
    id: inc.id,
    facilityId: inc.facilityId,
    roomId: inc.roomId,
    locationArea: inc.locationArea,
    assetId: inc.assetId,
    assigneeIds: members.assignee,
    followerIds: members.follower,
    assignees: personList(members.assignee, names),
    followers: personList(members.follower, names),
    /** Người chọn được khi đổi người thực hiện, theo dõi. */
    people,
    myRole: roleIn(members, ctx.userId),
    currentUserId: ctx.userId,
    canDelete:
      !!roleIn(members, ctx.userId) && can(ctx, 'incidents', inc.facilityId) && canDeleteIncident(ctx, inc, members),
    canEdit: !!roleIn(members, ctx.userId) && can(ctx, 'incidents', inc.facilityId) && canManageAsMember(ctx, members),
    /** Trao đổi và thêm ảnh: cả người theo dõi. */
    canComment: !!roleIn(members, ctx.userId) && can(ctx, 'incidents', inc.facilityId),
    dueOn: inc.dueOn,
    title: inc.title,
    description: inc.description,
    status: inc.status,
    priority: inc.priority,
    cost: inc.cost,
    /** Đã tính phí cho khách thì chi phí không sửa được nữa. */
    costLocked: !!inc.chargedOneOffId,
    payments,
    createdAt: inc.createdAt.toISOString(),
    facilityName: fac?.name ?? null,
    roomCode: room?.code ?? null,
    places: places.get(id) ?? [],
    assetLabel: asset ? `${asset.code} · ${asset.name}` : null,
    assigneeName:
      personList(members.assignee, names)
        .map((p) => p.name)
        .join(', ') || null,
    photos: photos.map((p) => ({ id: p.id, name: p.name })),
    links: links.map((l) => ({ id: l.id, title: l.title, status: l.status })),
    contacts: chipsFor(ctx, contactLinks).get(id) ?? [],
  }
}

/** Dữ liệu cho form sửa sự cố trong popup: toà, phòng, tài sản, người xử lý theo toà và sự cố cũ có thể gắn. */
export async function getIncidentEditOptions(db: DB, ctx: AccessContext, id: string) {
  await load(db, ctx, id)
  const scope = facilityScope(ctx)
  const inScope = <T extends { facilityId: string }>(rows: T[]) =>
    scope === 'all' ? rows : rows.filter((r) => scope.includes(r.facilityId))
  const [facs, roomRows, assetRows, past] = await Promise.all([
    db
      .select({ id: facilities.id, name: facilities.name, commonLocations: facilities.commonLocations })
      .from(facilities)
      .orderBy(facilities.name),
    db.select({ id: rooms.id, code: rooms.code, facilityId: rooms.facilityId }).from(rooms).orderBy(rooms.code),
    canView(ctx, 'assets')
      ? db
          .select({
            id: assets.id,
            code: assets.code,
            name: assets.name,
            category: assets.category,
            facilityId: assets.facilityId,
            locationKind: assets.locationKind,
            locationId: assets.locationId,
          })
          .from(assets)
          .where(ne(assets.status, 'disposed'))
          .orderBy(assets.code)
      : Promise.resolve([]),
    db
      .select()
      .from(incidents)
      .where(incidentMemberCondition(ctx.userId))
      .orderBy(desc(incidents.createdAt))
      .limit(300),
  ])
  const facilityRows = scope === 'all' ? facs : facs.filter((f) => scope.includes(f.id))
  const roomCode = new Map(roomRows.map((r) => [r.id, r.code]))
  const facName = new Map(facs.map((f) => [f.id, f.name]))
  const links = await listIncidentLinks(db, ctx, id)
  return {
    facilities: facilityRows,
    rooms: inScope(roomRows),
    assets: inScope(assetRows).map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      category: a.category,
      facilityId: a.facilityId,
      roomId: a.locationKind === 'room' ? a.locationId : null,
    })),
    peopleByFacility: Object.fromEntries(
      await Promise.all(facilityRows.map(async (f) => [f.id, await incidentCandidates(db, f.id)] as const)),
    ),
    pastIncidents: inScope(past)
      .filter((i) => i.id !== id)
      .map((i) => ({
        id: i.id,
        title: i.title,
        status: i.status,
        facilityId: i.facilityId,
        roomId: i.roomId,
        assetId: i.assetId,
        place: [
          facName.get(i.facilityId),
          i.roomId ? `Phòng ${roomCode.get(i.roomId) ?? ''}` : i.locationArea,
          dayVN(i.createdAt),
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    relatedIds: links.map((l) => l.id),
    contactIds: ((await listContactLinks(db, 'incident', [id])).get(id) ?? []).map((c) => c.id),
    contactOptions: can(ctx, 'contacts')
      ? (await listContacts(db, ctx, {})).map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group }))
      : [],
  }
}

/** Người không có quyền Xem liên hệ vẫn thấy tên, số điện thoại nhưng không nhận số tài khoản. */
function chipsFor(ctx: AccessContext, chips: Map<string, ContactChipData[]>): Map<string, ContactChipData[]> {
  if (canView(ctx, 'contacts')) return chips
  return new Map(
    [...chips].map(([id, list]) => [
      id,
      list.map((c) => ({ ...c, bankName: '', bankAccount: '', bankAccountName: '' })),
    ]),
  )
}

/** Tên tài sản và số sự cố cũ đã gắn của từng sự cố, để thẻ trên bảng hiện đủ ngữ cảnh. */
export async function incidentBoardExtras(db: DB, ctx: AccessContext, rows: Incident[]) {
  const assetIds = [...new Set(rows.map((r) => r.assetId).filter((x): x is string => !!x))]
  const ids = rows.map((r) => r.id)
  const [assetRows, linkRows] = await Promise.all([
    assetIds.length
      ? db
          .select({ id: assets.id, code: assets.code, name: assets.name })
          .from(assets)
          .where(inArray(assets.id, assetIds))
      : Promise.resolve([]),
    ids.length
      ? db
          .select({
            from: incidentLinks.incidentId,
            id: incidents.id,
            title: incidents.title,
            status: incidents.status,
            facilityId: incidents.facilityId,
          })
          .from(incidentLinks)
          .innerJoin(incidents, eq(incidents.id, incidentLinks.relatedIncidentId))
          .where(and(inArray(incidentLinks.incidentId, ids), incidentMemberCondition(ctx.userId)))
          .orderBy(desc(incidents.createdAt))
      : Promise.resolve([]),
  ])
  // Sự cố cũ gắn kèm có sẵn tiêu đề và trạng thái để thẻ hiện ngay, không cần tải lại; chỉ những cái trong phạm vi người dùng
  const scope = facilityScope(ctx)
  const related = new Map<string, { id: string; title: string; status: string }[]>()
  for (const l of linkRows) {
    if (scope !== 'all' && !scope.includes(l.facilityId)) continue
    const list = related.get(l.from) ?? []
    list.push({ id: l.id, title: l.title, status: l.status })
    related.set(l.from, list)
  }
  const members = await loadIncidentMembers(db, ids)
  const names = await memberNames(
    db,
    [...members.values()].flatMap((m) => [...m.assignee, ...m.follower]),
  )
  return {
    assetLabels: new Map(assetRows.map((a) => [a.id, `${a.code} · ${a.name}`])),
    members,
    memberNames: names,
    related,
    contacts: chipsFor(ctx, await listContactLinks(db, 'incident', ids)),
  }
}

export async function createIncident(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<Incident & { added: AddedMember[] }> {
  const data = parse(createSchema, input)
  const members = splitMembers(data.assigneeIds, data.followerIds)
  return db.transaction(async (tx) => {
    // Có `places` thì vị trí lấy hoàn toàn từ đó, không suy từ roomId hay tài sản.
    const placed = data.places !== undefined
    let facilityId = data.facilityId,
      roomId = placed ? null : (data.roomId ?? null)
    if (data.assetId) {
      const [a] = await tx.select().from(assets).where(eq(assets.id, data.assetId))
      if (!a) throw new NotFoundError()
      facilityId = a.facilityId
      if (!placed && !roomId && a.locationKind === 'room') roomId = a.locationId
    }
    const firstRoom = data.places?.find((p) => p.roomId)?.roomId
    if (!facilityId && firstRoom) {
      const [r] = await tx.select({ facilityId: rooms.facilityId }).from(rooms).where(eq(rooms.id, firstRoom))
      if (!r) throw new NotFoundError()
      facilityId = r.facilityId
    }
    if (roomId) {
      const [r] = await tx.select().from(rooms).where(eq(rooms.id, roomId))
      if (!r) throw new NotFoundError()
      facilityId = r.facilityId
    }
    if (!facilityId)
      throw new ValidationError('Chọn cơ sở, phòng hoặc tài sản', { facilityId: 'Chọn cơ sở, phòng hoặc tài sản' })
    assertCan(ctx, 'incidents', facilityId)
    await assertCandidates(tx, facilityId, members)
    const wanted = await normalizePlaces(tx, facilityId, data.places ?? legacyPlace(roomId, data.locationArea))
    const [row] = await tx
      .insert(incidents)
      .values({
        facilityId,
        ...mirrorOf(wanted),
        assetId: data.assetId ?? null,
        title: data.title,
        description: data.description,
        priority: data.priority,
        dueOn: data.dueOn ?? null,
        cost: data.cost ?? null,
        reportedBy: ctx.userId,
        ...(data.reportedOn ? { createdAt: reportedAt(data.reportedOn, new Date()) } : {}),
      })
      .returning()
    await writeIncidentMembers(tx, row.id, members)
    await writePlaces(tx, row.id, wanted)
    await replaceLinks(tx, ctx, row.id, data.relatedIds)
    if (data.contactIds.length)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'incident',
        entityId: row.id,
        contactIds: data.contactIds,
        role: 'Người xử lý',
      })
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'incident',
      entityId: row.id,
      facilityId,
      summary: `Báo sự cố: ${row.title}`,
      after: { ...row, members },
    })
    return { ...row, added: addedMembers(noMembers(), members).filter((m) => m.userId !== ctx.userId) }
  })
}
export async function updateIncident(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<Incident & { added: AddedMember[] }> {
  const data = parse(updateSchema, input)
  return db.transaction(async (tx) => {
    const before = await load(tx as unknown as DB, ctx, id)
    if (before.chargedOneOffId && data.cost !== undefined)
      throw new ValidationError('Sự cố đã tính phí cho khách, không sửa chi phí')
    const {
      relatedIds,
      contactIds,
      facilityId: wantFacility,
      reportedOn: wantReportedOn,
      places,
      assigneeIds: wantAssignees,
      followerIds: wantFollowers,
      ...fields
    } = data
    const beforeMembers = await membersOf(tx, id)
    const members =
      wantAssignees || wantFollowers
        ? splitMembers(wantAssignees ?? beforeMembers.assignee, wantFollowers ?? beforeMembers.follower)
        : beforeMembers
    // Đổi vị trí: tính lại toà từ tài sản/phòng như lúc báo mới
    let patch: Partial<typeof incidents.$inferInsert> = { ...fields }
    if (wantReportedOn && wantReportedOn !== todayVN(before.createdAt))
      patch.createdAt = reportedAt(wantReportedOn, before.createdAt)
    let wantedPlaces: Awaited<ReturnType<typeof normalizePlaces>> | null = null
    if (
      wantFacility !== undefined ||
      data.roomId !== undefined ||
      data.assetId !== undefined ||
      data.locationArea !== undefined ||
      places !== undefined
    ) {
      const placed = places !== undefined
      let facilityId = wantFacility ?? before.facilityId
      let roomId = placed ? null : data.roomId !== undefined ? data.roomId : before.roomId
      const assetId = data.assetId !== undefined ? data.assetId : before.assetId
      if (assetId && data.assetId !== undefined) {
        const [a] = await tx.select().from(assets).where(eq(assets.id, assetId))
        if (!a) throw new NotFoundError()
        facilityId = a.facilityId
        if (!placed && !roomId && a.locationKind === 'room') roomId = a.locationId
      }
      if (roomId) {
        const [r] = await tx.select().from(rooms).where(eq(rooms.id, roomId))
        if (!r) throw new NotFoundError()
        facilityId = r.facilityId
      }
      assertCan(ctx, 'incidents', facilityId)
      // Sang toà khác thì vị trí cũ không còn đúng.
      const area = data.locationArea ?? (facilityId === before.facilityId ? before.locationArea : '')
      if (placed) {
        wantedPlaces = await normalizePlaces(tx, facilityId, places)
        patch = { ...patch, facilityId, assetId, ...mirrorOf(wantedPlaces) }
      } else {
        patch = { ...patch, facilityId, roomId, assetId, locationArea: roomId ? '' : area }
        // Chỉ ghi lại vị trí khi phòng hoặc khu chung thật sự đổi, để không làm mất các vị trí khác của sự cố.
        if (roomId !== before.roomId || (roomId ? '' : area) !== before.locationArea)
          wantedPlaces = await normalizePlaces(tx, facilityId, legacyPlace(roomId, area))
      }
    }
    if (members !== beforeMembers)
      await assertCandidates(tx, (patch.facilityId as string) ?? before.facilityId, members, beforeMembers)
    const [row] = await tx
      .update(incidents)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(incidents.id, id))
      .returning()
    if (members !== beforeMembers) await writeIncidentMembers(tx, id, members)
    if (wantedPlaces) await writePlaces(tx, id, wantedPlaces)
    if (relatedIds !== undefined) await replaceLinks(tx, ctx, id, relatedIds)
    if (contactIds !== undefined)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'incident',
        entityId: id,
        contactIds,
        role: 'Người xử lý',
      })
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'incident',
      entityId: id,
      facilityId: before.facilityId,
      summary: `Sửa sự cố: ${row.title}`,
      before: { ...before, members: beforeMembers },
      after: { ...row, members },
    })
    return { ...row, added: addedMembers(beforeMembers, members).filter((m) => m.userId !== ctx.userId) }
  })
}
/** Vị trí của nhiều sự cố (danh sách, bảng thẻ). Chỉ gọi với sự cố người dùng đã xem được. */
export async function listIncidentPlaces(db: DB, incidentIds: string[]): Promise<Map<string, IncidentPlace[]>> {
  return loadPlaces(db, incidentIds)
}

const placeDoneSchema = z.object({ placeId: z.uuid(), done: z.boolean() })

/** Tick xong hoặc bỏ tick một vị trí của sự cố. Không tự đổi trạng thái sự cố. */
export async function setIncidentPlaceDone(db: DB, ctx: AccessContext, input: unknown): Promise<IncidentPlace> {
  const { placeId, done } = parse(placeDoneSchema, input)
  return db.transaction(async (tx) => {
    const [place] = await tx.select().from(incidentPlaces).where(eq(incidentPlaces.id, placeId))
    if (!place) throw new NotFoundError()
    const inc = await load(tx as unknown as DB, ctx, place.incidentId)
    await tx
      .update(incidentPlaces)
      .set({ doneAt: done ? new Date() : null, doneBy: done ? ctx.userId : null })
      .where(eq(incidentPlaces.id, placeId))
    await tx.update(incidents).set({ updatedAt: new Date() }).where(eq(incidents.id, inc.id))
    const updated = (await loadPlaces(tx, [inc.id])).get(inc.id)?.find((p) => p.id === placeId)
    if (!updated) throw new NotFoundError()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'incident',
      entityId: inc.id,
      facilityId: inc.facilityId,
      summary: `${updated.label} ${done ? 'đã xong' : 'bỏ đánh dấu xong'}: ${inc.title}`,
    })
    return updated
  })
}

/**
 * Người thực hiện hoặc admin có tên được xoá. Sự cố đã tính phí cho khách chỉ admin xoá được
 * (khoản phí vẫn nằm trong hợp đồng).
 */
export const canDeleteIncident = (ctx: AccessContext, row: Pick<Incident, 'chargedOneOffId'>, members: Members) =>
  canManageAsMember(ctx, members) && (!row.chargedOneOffId || ctx.isAdmin)

export async function deleteIncident(db: DB, ctx: AccessContext, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await load(tx as unknown as DB, ctx, id)
    if (!canDeleteIncident(ctx, before, await membersOf(tx, id)))
      throw new ValidationError('Sự cố đã tính phí cho khách, chỉ quản trị viên xoá được')
    await setContactLinks(tx as unknown as DB, ctx, { entityType: 'incident', entityId: id, contactIds: [] })
    await tx.delete(incidents).where(eq(incidents.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'incident',
      entityId: id,
      facilityId: before.facilityId,
      summary: `Xoá sự cố: ${before.title}`,
      before,
    })
  })
}

/** Cập nhật trạng thái sự cố. */
export async function setIncidentStatus(
  db: DB,
  ctx: AccessContext,
  id: string,
  status: IncidentStatus,
): Promise<Incident & { from: IncidentStatus }> {
  z.enum(['in_progress', 'done']).parse(status)
  return db.transaction(async (tx) => {
    const before = await load(tx as unknown as DB, ctx, id)
    const [row] = await tx
      .update(incidents)
      .set({ status, updatedAt: new Date() })
      .where(eq(incidents.id, id))
      .returning()
    // Sự cố hoàn thành thì mọi vị trí chưa tick coi như đã xong; mở lại sự cố thì giữ nguyên các tick.
    if (status === 'done')
      await tx
        .update(incidentPlaces)
        .set({ doneAt: new Date(), doneBy: ctx.userId })
        .where(and(eq(incidentPlaces.incidentId, id), isNull(incidentPlaces.doneAt)))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'incident',
      entityId: id,
      facilityId: before.facilityId,
      summary: `Sự cố "${row.title}" → ${status}`,
      before: { status: before.status },
      after: { status },
    })
    await recordIncidentStatusEvent(tx, ctx, id, before.status, row.status)
    return { ...row, from: before.status }
  })
}
export async function incidentsForAsset(db: DB, ctx: AccessContext, assetId: string) {
  assertCanView(ctx, 'incidents')
  const scope = facilityScope(ctx)
  const scopeCond =
    scope === 'all' ? undefined : scope.length ? inArray(incidents.facilityId, scope) : inArray(incidents.id, [])
  const rows = await db
    .select({
      id: incidents.id,
      title: incidents.title,
      status: incidents.status,
      createdAt: incidents.createdAt,
      cost: incidents.cost,
    })
    .from(incidents)
    .where(and(eq(incidents.assetId, assetId), scopeCond, incidentMemberCondition(ctx.userId)))
    .orderBy(desc(incidents.createdAt))
  const members = await loadIncidentMembers(
    db,
    rows.map((r) => r.id),
  )
  const [names, contacts] = await Promise.all([
    memberNames(
      db,
      [...members.values()].flatMap((m) => m.assignee),
    ),
    canView(ctx, 'contacts') && rows.length
      ? listContactLinks(
          db,
          'incident',
          rows.map((r) => r.id),
        )
      : Promise.resolve(new Map<string, ContactChipData[]>()),
  ])
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    createdAt: r.createdAt,
    cost: r.cost,
    assigneeName:
      personList(members.get(r.id)?.assignee ?? [], names)
        .map((p) => p.name)
        .join(', ') || null,
    contacts: contacts.get(r.id) ?? [],
  }))
}
const personList = (ids: string[], names: Map<string, string>) =>
  ids.map((id) => ({ id, name: names.get(id) ?? 'Người dùng đã xoá' }))

/** Người chọn được làm thực hiện hoặc theo dõi ở một cơ sở — cho form báo sự cố. */
export async function listAssignees(db: DB, ctx: AccessContext, facilityId: string) {
  assertCanView(ctx, 'incidents', facilityId)
  return incidentCandidates(db, facilityId)
}

export function registerIncidentFileOwner() {
  registerOwnerResolver('incident_photo', async (db, id) => {
    const [row] = await db
      .select({ f: incidents.facilityId, reportedBy: incidents.reportedBy, recordedAt: incidents.recordedAt })
      .from(incidents)
      .where(eq(incidents.id, id))
    if (!row) throw new NotFoundError()
    const members = await membersOf(db, id)
    return {
      facilityId: row.f,
      // Chỉ người có tên mới xem ảnh; người theo dõi thêm được ảnh vì trao đổi có đính ảnh.
      allows: async (ctx, write) => {
        if (!write && (await hasIncidentViewGrant(db, ctx, id))) return true
        if (roleIn(members, ctx.userId)) return write ? can(ctx, 'incidents', row.f) : canView(ctx, 'incidents', row.f)
        return (
          write &&
          row.reportedBy === ctx.userId &&
          Date.now() - row.recordedAt.getTime() < CREATOR_UPLOAD_MS &&
          can(ctx, 'incidents', row.f)
        )
      },
      allowsDelete: (ctx) => canManageAsMember(ctx, members),
    }
  })
}

registerContactEntityResolver('incident', async (db, ids, ctx) => {
  const rows = await db
    .select({
      id: incidents.id,
      title: incidents.title,
      createdAt: incidents.createdAt,
      facilityId: incidents.facilityId,
    })
    .from(incidents)
    .where(and(inArray(incidents.id, ids), incidentMemberCondition(ctx.userId)))
  return new Map(
    rows
      .filter((r) => canView(ctx, 'incidents', r.facilityId))
      .map((r) => [r.id, { title: r.title, sub: dayVN(r.createdAt), href: `/incidents/${r.id}` }]),
  )
})

/**
 * Gợi ý ai nên xử lý sự cố, dựa trên các sự cố đã xong có nội dung giống (tiêu đề, mô tả).
 * Chỉ xét sự cố trong phạm vi cơ sở của người dùng; người xử lý là nhân viên hoặc liên hệ đã gắn.
 */
export async function suggestIncidentHandlers(
  db: DB,
  ctx: AccessContext,
  input: { title: string; description?: string },
): Promise<HandlerSuggestion[]> {
  assertCanView(ctx, 'incidents')
  const title = (input.title ?? '').slice(0, 300)
  if (title.trim().length < 3) return []
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []
  const rows = await db
    .select({
      id: incidents.id,
      title: incidents.title,
      description: incidents.description,
    })
    .from(incidents)
    .where(
      and(
        eq(incidents.status, 'done'),
        scope === 'all' ? undefined : inArray(incidents.facilityId, scope),
        incidentMemberCondition(ctx.userId),
      ),
    )
    .orderBy(desc(incidents.createdAt))
    .limit(500)
  const contactsByIncident = canView(ctx, 'contacts')
    ? await listContactLinks(
        db,
        'incident',
        rows.map((r) => r.id),
      )
    : new Map<string, ContactChipData[]>()
  const members = await loadIncidentMembers(
    db,
    rows.map((r) => r.id),
  )
  const names = await memberNames(
    db,
    [...members.values()].flatMap((m) => m.assignee),
  )
  const history: PastHandledIncident[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    handlers: [
      ...personList(members.get(r.id)?.assignee ?? [], names).map((p) => ({ kind: 'staff' as const, ...p })),
      ...(contactsByIncident.get(r.id) ?? []).map((c) => ({ kind: 'contact' as const, id: c.id, name: c.name })),
    ],
  }))
  return suggestHandlers({ title, description: (input.description ?? '').slice(0, 2000) }, history)
}
