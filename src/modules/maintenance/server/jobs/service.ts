import { z } from 'zod'
import { and, asc, desc, eq, gte, ilike, inArray, lte, sql, type SQL } from 'drizzle-orm'
import { assets, maintenanceJobs, maintenanceLogs, rooms, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  canDelete,
  facilityScope,
  ForbiddenError,
  NotFoundError,
  type AccessContext,
  assertCanView,
  canView,
} from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import {
  listContactLinks,
  registerContactEntityResolver,
  setContactLinks,
  type ContactChipData,
} from '@/modules/contacts'
import { deleteFile, getStorage, listFiles, recordAudit, registerOwnerResolver } from '@/modules/platform'
import { userNamesByIds } from '@/modules/users'
import { cycleState, dueStatus, nextDueOn, type DueStatus, type Interval } from '../../domain/due-date'
import { jobFilterSchema, jobInputSchema, logDoneSchema } from './schemas'

export type MaintenanceJob = typeof maintenanceJobs.$inferSelect
export type JobItem = MaintenanceJob & {
  roomCode: string | null
  /** Các phòng của việc nhiều phòng; rỗng với việc một phòng hoặc cả toà. */
  jobRooms: { id: string; code: string }[]
  /** Phòng đã làm trong đợt đang dở (việc nhiều phòng). */
  doneRoomIds: string[]
  assetLabel: string | null
  status: DueStatus
  lastDoneOn: string | null
  lastDoneBy: string | null
  /** Ngày hoàn tất từng đợt, để xem trước hạn kế tiếp khi ghi thêm một lần. */
  doneDates: string[]
  /** Người liên hệ phụ trách việc (thợ, nhà cung cấp). */
  contacts: ContactChipData[]
}
export type JobLogItem = {
  id: string
  doneOn: string
  doneByName: string | null
  contacts: ContactChipData[]
  cost: number | null
  roomCodes: string[]
  note: string
  photos: { id: string; name: string }[]
}
export type DueMaintenanceItem = {
  jobId: string
  name: string
  facilityId: string
  roomCode: string | null
  roomId: string | null
  nextDueOn: string
  status: 'overdue' | 'soon'
  lastDoneOn: string | null
}

const intervalOf = (j: Pick<MaintenanceJob, 'intervalValue' | 'intervalUnit'>): Interval => ({
  value: j.intervalValue,
  unit: j.intervalUnit,
})

async function loadJob(tx: Pick<DB, 'select'>, ctx: AccessContext, id: string, view = false): Promise<MaintenanceJob> {
  const q = tx.select().from(maintenanceJobs).where(eq(maintenanceJobs.id, id))
  const [job] = await (!view ? q.for('update') : q)
  if (!job) throw new NotFoundError()
  ;(view ? assertCanView : assertCan)(ctx, 'maintenance', job.facilityId)
  return job
}

async function checkRoom(tx: Pick<DB, 'select'>, facilityId: string, roomId: string | null) {
  if (!roomId) return
  const [r] = await tx.select({ f: rooms.facilityId }).from(rooms).where(eq(rooms.id, roomId))
  if (!r || r.f !== facilityId)
    throw new ValidationError('Phòng không thuộc toà đã chọn', { roomId: 'Phòng không thuộc toà đã chọn' })
}

/** Chuẩn hoá phạm vi phòng: một phòng lưu ở roomId, từ hai phòng lưu ở roomIds. */
async function resolveRooms(
  tx: Pick<DB, 'select'>,
  data: { facilityId: string; roomId: string | null; roomIds: string[] },
) {
  const ids = [...new Set(data.roomIds.length ? data.roomIds : data.roomId ? [data.roomId] : [])]
  for (const id of ids) await checkRoom(tx, data.facilityId, id)
  return { roomId: ids.length === 1 ? ids[0] : null, roomIds: ids.length > 1 ? ids : [] }
}

async function roomCodeMap(db: Pick<DB, 'select'>, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const rows = await db
    .select({ id: rooms.id, code: rooms.code })
    .from(rooms)
    .where(inArray(rooms.id, [...new Set(ids)]))
  return new Map(rows.map((r) => [r.id, r.code]))
}

const codesOf = (map: Map<string, string>, ids: string[]) =>
  ids.flatMap((id) => map.get(id) ?? []).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))

const roomsOf = (map: Map<string, string>, ids: string[]) =>
  ids
    .flatMap((id) => (map.has(id) ? [{ id, code: map.get(id)! }] : []))
    .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }))

async function checkAsset(tx: Pick<DB, 'select'>, facilityId: string, assetId: string | null) {
  if (!assetId) return
  const [a] = await tx.select({ f: assets.facilityId }).from(assets).where(eq(assets.id, assetId))
  if (!a || a.f !== facilityId)
    throw new ValidationError('Thiết bị không thuộc toà đã chọn', { assetId: 'Thiết bị không thuộc toà đã chọn' })
}

async function recomputeDue(tx: Pick<DB, 'select' | 'update'>, job: MaintenanceJob): Promise<string> {
  const existingRooms = job.roomIds.length
    ? await tx.select({ id: rooms.id }).from(rooms).where(inArray(rooms.id, job.roomIds))
    : []
  const activeRoomIds = existingRooms.map((r) => r.id)
  const logs = await tx
    .select({ doneOn: maintenanceLogs.doneOn, roomIds: maintenanceLogs.roomIds })
    .from(maintenanceLogs)
    .where(eq(maintenanceLogs.jobId, job.id))
    .orderBy(asc(maintenanceLogs.doneOn), asc(maintenanceLogs.createdAt))
  const due = nextDueOn(
    { interval: intervalOf(job), scheduleMode: job.scheduleMode, anchorDate: job.anchorDate },
    cycleState(activeRoomIds, logs).completedOn,
  )
  await tx.update(maintenanceJobs).set({ nextDueOn: due, updatedAt: new Date() }).where(eq(maintenanceJobs.id, job.id))
  return due
}

export async function createJob(db: DB, ctx: AccessContext, input: unknown): Promise<MaintenanceJob> {
  const data = parseInput(jobInputSchema, input)
  assertCan(ctx, 'maintenance', data.facilityId)
  const scope = await resolveRooms(db, data)
  await checkAsset(db, data.facilityId, data.assetId)
  const { contactIds, ...fields } = data
  const [row] = await db
    .insert(maintenanceJobs)
    .values({
      ...fields,
      ...scope,
      nextDueOn: data.anchorDate,
      createdBy: ctx.userId,
    })
    .returning()
  if (contactIds?.length)
    await setContactLinks(db, ctx, {
      entityType: 'maintenance_job',
      entityId: row.id,
      contactIds,
      role: 'Người phụ trách',
    })
  await recordAudit(db, ctx, {
    action: 'create',
    entity: 'maintenance_job',
    entityId: row.id,
    facilityId: row.facilityId,
    summary: `Thêm việc định kỳ: ${row.name}`,
    after: row,
  })
  return row
}

export async function updateJob(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<MaintenanceJob> {
  const data = parseInput(jobInputSchema, input)
  return db.transaction(async (tx) => {
    const before = await loadJob(tx, ctx, id)
    assertCan(ctx, 'maintenance', data.facilityId)
    const scope = await resolveRooms(tx, data)
    await checkAsset(tx, data.facilityId, data.assetId)
    const { contactIds, ...fields } = data
    const [row] = await tx
      .update(maintenanceJobs)
      .set({ ...fields, ...scope, updatedAt: new Date() })
      .where(eq(maintenanceJobs.id, id))
      .returning()
    if (contactIds !== undefined)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'maintenance_job',
        entityId: id,
        contactIds,
        role: 'Người phụ trách',
      })
    await recomputeDue(tx, row)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'maintenance_job',
      entityId: id,
      facilityId: row.facilityId,
      summary: `Sửa việc định kỳ: ${row.name}`,
      before,
      after: row,
    })
    return row
  })
}

export async function setJobActive(db: DB, ctx: AccessContext, id: string, active: boolean): Promise<void> {
  const job = await loadJob(db, ctx, id)
  await db.update(maintenanceJobs).set({ isActive: active, updatedAt: new Date() }).where(eq(maintenanceJobs.id, id))
  await recordAudit(db, ctx, {
    action: 'update',
    entity: 'maintenance_job',
    entityId: id,
    facilityId: job.facilityId,
    summary: `${active ? 'Bật lại' : 'Tắt'} việc định kỳ: ${job.name}`,
  })
}

export async function deleteJob(db: DB, ctx: AccessContext, id: string): Promise<void> {
  const storage = getStorage()
  const { fileIds } = await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as DB
    const job = await loadJob(tx, ctx, id)
    assertCanDelete(ctx, 'maintenance', job.facilityId)
    const logs = await tx.select({ id: maintenanceLogs.id }).from(maintenanceLogs).where(eq(maintenanceLogs.jobId, id))
    const idsToDelete: string[] = []
    for (const l of logs) {
      for (const f of await listFiles(tx, ctx, 'maintenance_log_photo', l.id)) idsToDelete.push(f.id)
      await setContactLinks(tx, ctx, { entityType: 'maintenance_log', entityId: l.id, contactIds: [] })
    }
    await setContactLinks(tx, ctx, { entityType: 'maintenance_job', entityId: id, contactIds: [] })
    await tx.delete(maintenanceJobs).where(eq(maintenanceJobs.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'maintenance_job',
      entityId: id,
      facilityId: job.facilityId,
      summary: `Xoá việc định kỳ: ${job.name}`,
      before: job,
    })
    return { fileIds: idsToDelete }
  })
  for (const fileId of fileIds) {
    await deleteFile(db, ctx, storage, fileId).catch(() => {})
  }
}

export async function listJobs(db: DB, ctx: AccessContext, filter: unknown = {}): Promise<JobItem[]> {
  assertCanView(ctx, 'maintenance')
  const f = parseInput(jobFilterSchema, filter)
  const scope = facilityScope(ctx)
  const conds: (SQL | undefined)[] = []
  if (scope !== 'all') conds.push(scope.length ? inArray(maintenanceJobs.facilityId, scope) : sql`false`)
  if (f.facilityId) conds.push(eq(maintenanceJobs.facilityId, f.facilityId))
  if (f.roomId)
    conds.push(sql`(${maintenanceJobs.roomId} = ${f.roomId} or ${f.roomId}::uuid = any(${maintenanceJobs.roomIds}))`)
  if (f.q) conds.push(ilike(maintenanceJobs.name, `%${f.q.replace(/[%_\\]/g, '\\$&')}%`))
  if (f.tab === 'due') conds.push(eq(maintenanceJobs.isActive, true))
  if (f.tab === 'off') conds.push(eq(maintenanceJobs.isActive, false))
  const rows = await db
    .select({ job: maintenanceJobs, roomCode: rooms.code, assetCode: assets.code, assetName: assets.name })
    .from(maintenanceJobs)
    .leftJoin(rooms, eq(rooms.id, maintenanceJobs.roomId))
    .leftJoin(assets, eq(assets.id, maintenanceJobs.assetId))
    .where(and(...conds))
    .orderBy(asc(maintenanceJobs.nextDueOn), asc(maintenanceJobs.name))
  const ids = rows.map((r) => r.job.id)
  const logs = ids.length
    ? await db
        .select()
        .from(maintenanceLogs)
        .where(inArray(maintenanceLogs.jobId, ids))
        .orderBy(desc(maintenanceLogs.doneOn), desc(maintenanceLogs.createdAt))
    : []
  const lastByJob = new Map<string, (typeof logs)[number]>()
  for (const l of logs) if (!lastByJob.has(l.jobId)) lastByJob.set(l.jobId, l)
  const lastLogs = [...lastByJob.values()]
  const names = await userNamesByIds(
    db,
    ctx,
    lastLogs.map((l) => l.doneByUserId).filter((x): x is string => !!x),
  )
  const contacts = await listContactLinks(
    db,
    'maintenance_log',
    lastLogs.map((l) => l.id),
  )
  const jobContacts = await listContactLinks(db, 'maintenance_job', ids)
  const codes = await roomCodeMap(
    db,
    rows.flatMap((r) => r.job.roomIds),
  )
  const today = todayVN()
  return rows.map(({ job, roomCode, assetCode, assetName }) => {
    const last = lastByJob.get(job.id)
    const by = last
      ? ((last.doneByUserId ? names.get(last.doneByUserId) : null) ?? contacts.get(last.id)?.[0]?.name ?? null)
      : null
    // logs xếp mới → cũ
    const cycle = cycleState(job.roomIds, logs.filter((l) => l.jobId === job.id).reverse())
    return {
      ...job,
      roomCode,
      jobRooms: roomsOf(codes, job.roomIds),
      doneRoomIds: cycle.doneRoomIds,
      assetLabel: assetCode && assetName ? `${assetCode} · ${assetName}` : null,
      status: dueStatus(job.nextDueOn, today),
      lastDoneOn: last?.doneOn ?? null,
      lastDoneBy: by,
      doneDates: cycle.completedOn,
      contacts: jobContacts.get(job.id) ?? [],
    }
  })
}

async function buildLogItems(
  db: DB,
  ctx: AccessContext,
  logs: (typeof maintenanceLogs.$inferSelect)[],
): Promise<JobLogItem[]> {
  if (!logs.length) return []
  const names = await userNamesByIds(
    db,
    ctx,
    logs.map((l) => l.doneByUserId).filter((x): x is string => !!x),
  )
  const contacts = await listContactLinks(
    db,
    'maintenance_log',
    logs.map((l) => l.id),
  )
  const codes = await roomCodeMap(
    db,
    logs.flatMap((l) => l.roomIds),
  )
  const items: JobLogItem[] = []
  for (const l of logs) {
    const photos = await listFiles(db, ctx, 'maintenance_log_photo', l.id).catch(() => [])
    items.push({
      id: l.id,
      doneOn: l.doneOn,
      doneByName: l.doneByUserId ? (names.get(l.doneByUserId) ?? null) : null,
      contacts: contacts.get(l.id) ?? [],
      cost: l.cost,
      roomCodes: codesOf(codes, l.roomIds),
      note: l.note,
      photos: photos.map((p) => ({ id: p.id, name: p.name })),
    })
  }
  return items
}

/** Danh sách lịch bảo trì định kỳ gắn với một thiết bị/hạ tầng cụ thể, kèm các lần làm gần đây. */
export async function listMaintenanceForAsset(
  db: DB,
  ctx: AccessContext,
  assetId: string,
): Promise<Array<JobItem & { logs: JobLogItem[] }>> {
  if (!canView(ctx, 'maintenance') && !canView(ctx, 'assets')) throw new ForbiddenError()
  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId))
  if (!asset) return []
  const scope = facilityScope(ctx)
  if (scope !== 'all' && !scope.includes(asset.facilityId)) throw new NotFoundError()

  const rows = await db
    .select({ job: maintenanceJobs, roomCode: rooms.code })
    .from(maintenanceJobs)
    .leftJoin(rooms, eq(rooms.id, maintenanceJobs.roomId))
    .where(eq(maintenanceJobs.assetId, assetId))
    .orderBy(asc(maintenanceJobs.nextDueOn), asc(maintenanceJobs.name))
  if (!rows.length) return []

  const ids = rows.map((r) => r.job.id)
  const allLogs = await db
    .select()
    .from(maintenanceLogs)
    .where(inArray(maintenanceLogs.jobId, ids))
    .orderBy(desc(maintenanceLogs.doneOn), desc(maintenanceLogs.createdAt))
  const jobContacts = await listContactLinks(db, 'maintenance_job', ids)
  const codes = await roomCodeMap(db, [...rows.flatMap((r) => r.job.roomIds), ...allLogs.flatMap((l) => l.roomIds)])
  const today = todayVN()
  const assetLabel = `${asset.code} · ${asset.name}`

  const out: Array<JobItem & { logs: JobLogItem[] }> = []
  for (const { job, roomCode } of rows) {
    const jobLogsRaw = allLogs.filter((l) => l.jobId === job.id)
    const logItems = await buildLogItems(db, ctx, jobLogsRaw)
    const last = logItems[0]
    const cycle = cycleState(job.roomIds, [...jobLogsRaw].reverse())
    out.push({
      ...job,
      roomCode,
      jobRooms: roomsOf(codes, job.roomIds),
      doneRoomIds: cycle.doneRoomIds,
      assetLabel,
      status: dueStatus(job.nextDueOn, today),
      lastDoneOn: last?.doneOn ?? null,
      lastDoneBy: last?.doneByName ?? last?.contacts[0]?.name ?? null,
      doneDates: cycle.completedOn,
      contacts: jobContacts.get(job.id) ?? [],
      logs: logItems,
    })
  }
  return out
}

export async function getJobDetail(
  db: DB,
  ctx: AccessContext,
  id: string,
): Promise<{ job: JobItem; logs: JobLogItem[] }> {
  await loadJob(db, ctx, id, true)
  const job = (await listJobs(db, ctx, { tab: 'all' })).find((j) => j.id === id)
  if (!job) throw new NotFoundError()
  const logs = await db
    .select()
    .from(maintenanceLogs)
    .where(eq(maintenanceLogs.jobId, id))
    .orderBy(desc(maintenanceLogs.doneOn), desc(maintenanceLogs.createdAt))
  const items = await buildLogItems(db, ctx, logs)
  return { job, logs: items }
}

/** Việc chứa một lần làm, để liên kết từ phiếu chi mở đúng việc; quyền xem kiểm khi mở việc. */
export async function getJobIdOfLog(db: DB, logId: string): Promise<string | undefined> {
  if (!z.uuid().safeParse(logId).success) return undefined
  const [log] = await db
    .select({ jobId: maintenanceLogs.jobId })
    .from(maintenanceLogs)
    .where(eq(maintenanceLogs.id, logId))
  return log?.jobId
}

/** Ghi một lần đã làm: người làm là nhân viên (mặc định người đang đăng nhập) hoặc người ngoài từ Liên hệ. Tính lại hạn kế tiếp. */
export async function logJobDone(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<{ logId: string; nextDueOn: string }> {
  const data = parseInput(logDoneSchema, input)
  return db.transaction(async (tx) => {
    const job = await loadJob(tx, ctx, data.jobId)
    const doneRooms = [...new Set(data.roomIds)].filter((id) => job.roomIds.includes(id))
    if (job.roomIds.length && !doneRooms.length)
      throw new ValidationError('Tích ít nhất một phòng đã làm', { roomIds: 'Tích ít nhất một phòng đã làm' })
    const doneBy = data.contactIds.length ? (data.doneByUserId ?? null) : (data.doneByUserId ?? ctx.userId)
    const [log] = await tx
      .insert(maintenanceLogs)
      .values({
        jobId: job.id,
        doneOn: data.doneOn,
        doneByUserId: doneBy,
        cost: data.cost ?? null,
        roomIds: doneRooms,
        note: data.note,
        createdBy: ctx.userId,
      })
      .returning()
    if (data.contactIds.length)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'maintenance_log',
        entityId: log.id,
        contactIds: data.contactIds,
        role: 'Người làm',
      })
    const due = await recomputeDue(tx, job)
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'maintenance_log',
      entityId: log.id,
      facilityId: job.facilityId,
      summary: `Ghi đã làm: ${job.name}`,
      after: log,
    })
    return { logId: log.id, nextDueOn: due }
  })
}

/** Xoá một lần ghi: người ghi hoặc người có quyền Xoá. Hạn kế tiếp tính lại. */
export async function deleteLog(db: DB, ctx: AccessContext, logId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [log] = await tx.select().from(maintenanceLogs).where(eq(maintenanceLogs.id, logId))
    if (!log) throw new NotFoundError()
    const job = await loadJob(tx, ctx, log.jobId)
    if (log.createdBy !== ctx.userId && !canDelete(ctx, 'maintenance', job.facilityId))
      throw new ForbiddenError('Chỉ người ghi hoặc người có quyền Xoá được xoá lần ghi này')
    await setContactLinks(tx as unknown as DB, ctx, { entityType: 'maintenance_log', entityId: logId, contactIds: [] })
    await tx.delete(maintenanceLogs).where(eq(maintenanceLogs.id, logId))
    await recomputeDue(tx, job)
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'maintenance_log',
      entityId: logId,
      facilityId: job.facilityId,
      summary: `Xoá lần ghi: ${job.name}`,
      before: log,
    })
  })
}

/** Việc quá hạn hoặc đến hạn trong `withinDays` ngày, trong phạm vi cơ sở người dùng; bỏ việc đã tắt. */
export async function listDueMaintenance(
  db: DB,
  ctx: AccessContext,
  opts: { withinDays: number; today: string },
): Promise<DueMaintenanceItem[]> {
  if (!canView(ctx, 'maintenance')) return []
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []
  const conds: (SQL | undefined)[] = [
    eq(maintenanceJobs.isActive, true),
    lte(maintenanceJobs.nextDueOn, addDays(opts.today, opts.withinDays)),
    scope === 'all' ? undefined : inArray(maintenanceJobs.facilityId, scope),
  ]
  const rows = await db
    .select({ job: maintenanceJobs, roomCode: rooms.code })
    .from(maintenanceJobs)
    .leftJoin(rooms, eq(rooms.id, maintenanceJobs.roomId))
    .where(and(...conds))
    .orderBy(asc(maintenanceJobs.nextDueOn))
  const ids = rows.map((r) => r.job.id)
  const lasts = ids.length
    ? await db
        .select({ jobId: maintenanceLogs.jobId, d: sql<string>`max(${maintenanceLogs.doneOn})` })
        .from(maintenanceLogs)
        .where(inArray(maintenanceLogs.jobId, ids))
        .groupBy(maintenanceLogs.jobId)
    : []
  const lastOn = new Map(lasts.map((l) => [l.jobId, l.d]))
  const codes = await roomCodeMap(
    db,
    rows.flatMap((r) => r.job.roomIds),
  )
  return rows.map(({ job, roomCode }) => ({
    jobId: job.id,
    name: job.name,
    facilityId: job.facilityId,
    roomCode: roomCode ?? (codesOf(codes, job.roomIds).join(', ') || null),
    roomId: job.roomId,
    nextDueOn: job.nextDueOn,
    status: job.nextDueOn < opts.today ? 'overdue' : 'soon',
    lastDoneOn: lastOn.get(job.id) ?? null,
  }))
}

/** Số lần đã làm và tổng chi trong tháng của `today` (yyyy-mm-dd), trong phạm vi cơ sở người dùng. */
export async function maintenanceMonthStats(
  db: DB,
  ctx: AccessContext,
  today: string,
): Promise<{ done: number; cost: number }> {
  assertCan(ctx, 'maintenance')
  const scope = facilityScope(ctx)
  const start = `${today.slice(0, 7)}-01`
  const conds: (SQL | undefined)[] = [
    gte(maintenanceLogs.doneOn, start),
    lte(maintenanceLogs.doneOn, today),
    scope === 'all' ? undefined : scope.length ? inArray(maintenanceJobs.facilityId, scope) : sql`false`,
  ]
  const [row] = await db
    .select({ n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(${maintenanceLogs.cost}), 0)::int` })
    .from(maintenanceLogs)
    .innerJoin(maintenanceJobs, eq(maintenanceJobs.id, maintenanceLogs.jobId))
    .where(and(...conds))
  return { done: row.n, cost: row.cost }
}

/** Nhân viên có thể ghi là người làm: người dùng đang hoạt động có quyền Bảo trì (hoặc admin). */
export async function listJobStaff(db: DB, ctx: AccessContext): Promise<{ id: string; name: string }[]> {
  assertCanView(ctx, 'maintenance')
  const rows = await db
    .select({
      id: userProfiles.id,
      name: userProfiles.fullName,
      isAdmin: userProfiles.isAdmin,
      perm: userPermissions.permission,
    })
    .from(userProfiles)
    .leftJoin(
      userPermissions,
      and(eq(userPermissions.userId, userProfiles.id), eq(userPermissions.permission, 'maintenance')),
    )
    .where(eq(userProfiles.isActive, true))
    .orderBy(asc(userProfiles.fullName))
  return rows.filter((r) => r.isAdmin || r.perm).map((r) => ({ id: r.id, name: r.name }))
}

registerOwnerResolver('maintenance_log_photo', async (db, id) => {
  const [row] = await db
    .select({ f: maintenanceJobs.facilityId })
    .from(maintenanceLogs)
    .innerJoin(maintenanceJobs, eq(maintenanceJobs.id, maintenanceLogs.jobId))
    .where(eq(maintenanceLogs.id, id))
  if (!row) throw new NotFoundError()
  return { facilityId: row.f }
})

registerContactEntityResolver('maintenance_job', async (db, ids, ctx) => {
  const rows = await db
    .select({ id: maintenanceJobs.id, name: maintenanceJobs.name, facilityId: maintenanceJobs.facilityId })
    .from(maintenanceJobs)
    .where(inArray(maintenanceJobs.id, ids))
  return new Map(
    rows
      .filter((r) => canView(ctx, 'maintenance', r.facilityId))
      .map((r) => [r.id, { title: r.name, sub: 'Phụ trách', href: `/maintenance?open=${r.id}` }]),
  )
})

registerContactEntityResolver('maintenance_log', async (db, ids, ctx) => {
  const rows = await db
    .select({
      id: maintenanceLogs.id,
      jobId: maintenanceJobs.id,
      name: maintenanceJobs.name,
      doneOn: maintenanceLogs.doneOn,
      facilityId: maintenanceJobs.facilityId,
    })
    .from(maintenanceLogs)
    .innerJoin(maintenanceJobs, eq(maintenanceJobs.id, maintenanceLogs.jobId))
    .where(inArray(maintenanceLogs.id, ids))
  return new Map(
    rows
      .filter((r) => canView(ctx, 'maintenance', r.facilityId))
      .map((r) => [r.id, { title: r.name, sub: r.doneOn, href: `/maintenance?open=${r.jobId}` }]),
  )
})
