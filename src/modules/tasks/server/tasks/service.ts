import { and, asc, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { facilities, files, rooms, taskComments, taskMembers, taskPlaces, tasks, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { canView, type AccessContext } from '@/domain/access'
import { backdated, dayVN, todayVN } from '@/domain/dates'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import {
  addedMembers,
  canManageAsMember,
  CREATOR_UPLOAD_MS,
  noMembers,
  roleIn,
  splitMembers,
  type Members,
} from '@/domain/members'
import {
  dedupePlaces,
  placesInputSchema,
  planPlaces,
  mirrorOf,
  toPlace,
  type Place,
  type PlaceTarget,
} from '@/domain/places'
import {
  listContactLinks,
  registerContactEntityResolver,
  setContactLinks,
  type ContactChipData,
} from '@/modules/contacts'
import { listFiles, recordAudit, registerOwnerResolver } from '@/modules/platform'
import {
  TASK_COMMENT_MAX_LENGTH,
  TASK_MAX_MEMBERS_PER_ROLE,
  TASK_MEMBER_ROLES,
  TASK_PRIORITIES,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskMemberRole,
  type TaskStatus,
} from '../../domain/constants'

type Task = typeof tasks.$inferSelect

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tiêu đề công việc').max(200, 'Tối đa 200 ký tự'),
  description: z.string().trim().max(4000, 'Tối đa 4000 ký tự').default(''),
  assigneeIds: z
    .array(z.uuid('Người thực hiện không hợp lệ'))
    .min(1, 'Chọn người thực hiện')
    .max(TASK_MAX_MEMBERS_PER_ROLE, 'Chọn quá nhiều người'),
  followerIds: z.array(z.uuid()).max(TASK_MAX_MEMBERS_PER_ROLE, 'Chọn quá nhiều người').default([]),
  dueOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Hạn không hợp lệ')
    .nullish()
    .transform((v) => v || null),
  /** Ngày giao (YYYY-MM-DD, giờ Việt Nam); bỏ trống là hôm nay. */
  assignedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày giao không hợp lệ')
    .nullish()
    .transform((v) => v || null),
  priority: z.enum(TASK_PRIORITIES).default('normal'),
  facilityId: z
    .uuid()
    .nullish()
    .transform((v) => v || null),
  /** Các phòng, khu chung cần làm trong cơ sở. */
  places: placesInputSchema.default([]),
  /** Thợ, nhà cung cấp ghi thêm; bỏ trống khi sửa thì giữ nguyên. */
  contactIds: z.array(z.uuid()).max(20, 'Tối đa 20 liên hệ').optional(),
})

const commentSchema = z.object({
  body: z.string().trim().max(TASK_COMMENT_MAX_LENGTH, 'Tối đa 2000 ký tự').default(''),
  mentionIds: z.array(z.uuid()).max(10).default([]),
  photoIds: z.array(z.uuid()).max(10, 'Tối đa 10 ảnh mỗi tin').default([]),
})

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input)
  if (!r.success) {
    const issue = r.error.issues[0]
    throw new ValidationError(issue.message, { [String(issue.path[0] ?? 'body')]: issue.message })
  }
  return r.data
}

/** Người được giao việc: admin hoặc người có quyền "Giao việc". */
export function canAssignTasks(ctx: AccessContext): boolean {
  return ctx.isAdmin || ctx.permissions.has('tasks')
}

export type TaskPerson = { id: string; name: string }

export type TaskItem = {
  id: string
  title: string
  description: string
  assignerId: string
  assignerName: string
  assignees: TaskPerson[]
  followers: TaskPerson[]
  dueOn: string | null
  priority: string
  status: TaskStatus
  facilityId: string | null
  facilityName: string | null
  /** Nơi làm: "Phòng 101", "Phòng 101 +2" khi nhiều vị trí, hoặc trống khi chưa chọn. */
  placeLabel: string
  places: Place[]
  /** Thợ, nhà cung cấp; số tài khoản chỉ có với người xem được Liên hệ. */
  contacts: ContactChipData[]
  completedAt: string | null
  createdAt: string
  /** Vai của người đang xem trong việc này. */
  myRole: TaskMemberRole | null
  canEdit: boolean
  /** Đổi trạng thái: người thực hiện, hoặc admin có tên trong việc. */
  canSetStatus: boolean
}

async function loadTask(db: Pick<DB, 'select'>, id: string): Promise<Task> {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError()
  const [row] = await db.select().from(tasks).where(eq(tasks.id, id))
  if (!row) throw new NotFoundError()
  return row
}

async function membersOf(db: Pick<DB, 'select'>, taskIds: string[]): Promise<Map<string, Members>> {
  const out = new Map<string, Members>(taskIds.map((id) => [id, noMembers()]))
  if (taskIds.length === 0) return out
  const rows = await db
    .select({ taskId: taskMembers.taskId, userId: taskMembers.userId, role: taskMembers.role })
    .from(taskMembers)
    .where(inArray(taskMembers.taskId, taskIds))
    .orderBy(taskMembers.createdAt)
  for (const r of rows) out.get(r.taskId)?.[r.role].push(r.userId)
  return out
}

/** Người không có tên trong việc (kể cả người giao và admin) không biết công việc tồn tại. */
async function loadVisible(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  id: string,
): Promise<{ task: Task; members: Members }> {
  const task = await loadTask(db, id)
  const members = (await membersOf(db, [id])).get(id)!
  if (!roleIn(members, ctx.userId)) throw new NotFoundError()
  return { task, members }
}

async function placesOf(db: Pick<DB, 'select'>, taskIds: string[]): Promise<Map<string, Place[]>> {
  const out = new Map<string, Place[]>()
  if (taskIds.length === 0) return out
  const rows = await db
    .select({ place: taskPlaces, roomCode: rooms.code })
    .from(taskPlaces)
    .leftJoin(rooms, eq(rooms.id, taskPlaces.roomId))
    .where(inArray(taskPlaces.taskId, taskIds))
    .orderBy(asc(taskPlaces.sortOrder), asc(taskPlaces.createdAt))
  for (const { place, roomCode } of rows) {
    const list = out.get(place.taskId) ?? []
    list.push(toPlace(place, roomCode ?? null))
    out.set(place.taskId, list)
  }
  return out
}

/** Người không có quyền Xem liên hệ vẫn thấy tên, số điện thoại nhưng không nhận số tài khoản. */
async function contactsOf(db: DB, ctx: AccessContext, taskIds: string[]): Promise<Map<string, ContactChipData[]>> {
  const links = await listContactLinks(db, 'task', taskIds)
  if (canView(ctx, 'contacts')) return links
  return new Map(
    [...links].map(([id, list]) => [
      id,
      list.map((c) => ({ ...c, bankName: '', bankAccount: '', bankAccountName: '' })),
    ]),
  )
}

async function namesOf(db: Pick<DB, 'select'>, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(inArray(userProfiles.id, [...new Set(ids)]))
  return new Map(rows.map((r) => [r.id, r.name]))
}

async function toItems(db: DB, ctx: AccessContext, rows: Task[]): Promise<TaskItem[]> {
  const members = await membersOf(
    db,
    rows.map((r) => r.id),
  )
  const names = await namesOf(
    db,
    rows.flatMap((r) => {
      const m = members.get(r.id)!
      return [r.assignerId, ...m.assignee, ...m.follower]
    }),
  )
  const facilityIds = [...new Set(rows.flatMap((r) => (r.facilityId ? [r.facilityId] : [])))]
  const facilityNames = new Map(
    facilityIds.length === 0
      ? []
      : (
          await db
            .select({ id: facilities.id, name: facilities.name })
            .from(facilities)
            .where(inArray(facilities.id, facilityIds))
        ).map((f) => [f.id, f.name]),
  )
  const ids = rows.map((r) => r.id)
  const places = await placesOf(db, ids)
  const contacts = await contactsOf(db, ctx, ids)
  const people = (ids: string[]): TaskPerson[] => ids.map((id) => ({ id, name: names.get(id) ?? 'Người dùng đã xoá' }))
  return rows.map((r) => {
    const m = members.get(r.id)!
    const taskPlaceList = places.get(r.id) ?? []
    const role = roleIn(m, ctx.userId)
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      assignerId: r.assignerId,
      assignerName: names.get(r.assignerId) ?? 'Người dùng đã xoá',
      assignees: people(m.assignee),
      followers: people(m.follower),
      dueOn: r.dueOn,
      priority: r.priority,
      status: r.status as TaskStatus,
      facilityId: r.facilityId,
      facilityName: r.facilityId ? (facilityNames.get(r.facilityId) ?? null) : null,
      placeLabel: taskPlaceList.length
        ? `${taskPlaceList[0].label}${taskPlaceList.length > 1 ? ` +${taskPlaceList.length - 1}` : ''}`
        : '',
      places: taskPlaceList,
      contacts: contacts.get(r.id) ?? [],
      completedAt: r.completedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      myRole: role,
      canEdit: canManageAsMember(ctx, m),
      canSetStatus: canManageAsMember(ctx, m),
    }
  })
}

/** Chỉ việc người xem có tên (thực hiện hoặc theo dõi). Mới giao trước. */
export async function listTasks(db: DB, ctx: AccessContext): Promise<TaskItem[]> {
  const rows = await db
    .select()
    .from(tasks)
    .where(
      sql`exists (select 1 from ${taskMembers} where ${taskMembers.taskId} = ${tasks.id} and ${taskMembers.userId} = ${ctx.userId})`,
    )
    .orderBy(desc(tasks.createdAt))
  return toItems(db, ctx, rows)
}

export async function getTask(db: DB, ctx: AccessContext, id: string): Promise<TaskItem> {
  const { task } = await loadVisible(db, ctx, id)
  return (await toItems(db, ctx, [task]))[0]
}

/** Có ít nhất một việc người này sửa được (dù không có quyền Giao việc). */
async function managesAnyTask(db: Pick<DB, 'select'>, ctx: AccessContext): Promise<boolean> {
  const [row] = await db
    .select({ id: taskMembers.taskId })
    .from(taskMembers)
    .where(and(eq(taskMembers.userId, ctx.userId), ctx.isAdmin ? undefined : eq(taskMembers.role, 'assignee')))
    .limit(1)
  return !!row
}

export type TaskAssignee = TaskPerson
/** Người có thể đưa vào việc: mọi tài khoản đang hoạt động. Chỉ người giao việc mới hoặc sửa được việc mới cần danh sách này. */
export async function listTaskAssignees(db: DB, ctx: AccessContext): Promise<TaskAssignee[]> {
  if (!canAssignTasks(ctx) && !(await managesAnyTask(db, ctx))) throw new ForbiddenError()
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.isActive, true))
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

/** Mọi người trong danh sách phải là tài khoản đang hoạt động; người đã có sẵn trong việc không bị kiểm lại. */
async function assertActiveUsers(db: Pick<DB, 'select'>, ids: string[], field: string, keep: string[] = []) {
  const check = [...new Set(ids)].filter((id) => !keep.includes(id))
  if (check.length === 0) return
  const found = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .where(and(inArray(userProfiles.id, check), eq(userProfiles.isActive, true)))
  if (found.length !== check.length) {
    const message = field === 'assigneeIds' ? 'Người thực hiện không hợp lệ' : 'Có người không hợp lệ'
    throw new ValidationError(message, { [field]: message })
  }
}

async function assertTaskFacility(db: Pick<DB, 'select'>, ctx: AccessContext, facilityId: string | null) {
  if (!facilityId) return
  if (!ctx.isAdmin && !ctx.facilityIds.has(facilityId)) throw new NotFoundError()
  const [f] = await db.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, facilityId))
  if (!f) throw new NotFoundError()
}

/** Nơi làm chỉ chọn được sau khi đã chọn cơ sở, và mọi phòng phải thuộc cơ sở đó. */
async function normalizeTaskPlaces(
  db: Pick<DB, 'select'>,
  facilityId: string | null,
  input: { roomId?: string | null; area?: string }[],
): Promise<PlaceTarget[]> {
  const places = dedupePlaces(input)
  if (places.length === 0) return places
  if (!facilityId) {
    throw new ValidationError('Chọn cơ sở trước khi chọn vị trí', { facilityId: 'Chọn cơ sở trước khi chọn vị trí' })
  }
  const roomIds = places.flatMap((p) => (p.roomId ? [p.roomId] : []))
  if (roomIds.length) {
    const found = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(and(inArray(rooms.id, roomIds), eq(rooms.facilityId, facilityId)))
    if (found.length !== roomIds.length)
      throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { places: 'Phòng không thuộc cơ sở đã chọn' })
  }
  return places
}

async function writeTaskPlaces(
  tx: Pick<DB, 'select' | 'insert' | 'update' | 'delete'>,
  taskId: string,
  wanted: PlaceTarget[],
) {
  const existing = await tx.select().from(taskPlaces).where(eq(taskPlaces.taskId, taskId))
  const { drop, move, add } = planPlaces(existing, wanted)
  if (drop.length) await tx.delete(taskPlaces).where(inArray(taskPlaces.id, drop))
  for (const { id, sortOrder } of move) await tx.update(taskPlaces).set({ sortOrder }).where(eq(taskPlaces.id, id))
  if (add.length) await tx.insert(taskPlaces).values(add.map((place) => ({ taskId, ...place })))
}

/** Đặt thợ, nhà cung cấp của việc (gọi sau khi đã kiểm quyền với việc). */
const linkContacts = (tx: unknown, ctx: AccessContext, taskId: string, contactIds: string[]) =>
  setContactLinks(tx as DB, ctx, { entityType: 'task', entityId: taskId, contactIds })

type TaskInput = z.infer<typeof taskSchema>

/** Ghi người tham gia, giữ nguyên thời điểm được thêm của người không đổi (dùng khi chuyển người theo dõi sớm nhất). */
async function writeMembers(db: Pick<DB, 'insert' | 'delete'>, taskId: string, members: Members) {
  const rows = TASK_MEMBER_ROLES.flatMap((role) => members[role].map((userId) => ({ taskId, userId, role })))
  await db.delete(taskMembers).where(
    and(
      eq(taskMembers.taskId, taskId),
      notInArray(
        taskMembers.userId,
        rows.map((r) => r.userId),
      ),
    ),
  )
  for (const row of rows)
    await db
      .insert(taskMembers)
      .values(row)
      .onConflictDoUpdate({ target: [taskMembers.taskId, taskMembers.userId], set: { role: row.role } })
}

function taskColumns(data: TaskInput, places: PlaceTarget[]) {
  // Người tham gia, vị trí và thợ nằm ở bảng riêng; hai cột vị trí giữ vị trí đầu tiên.
  return {
    title: data.title,
    description: data.description,
    dueOn: data.dueOn,
    priority: data.priority,
    facilityId: data.facilityId,
    ...mirrorOf(places),
  }
}

/** Người vừa được đưa vào việc, trừ người thao tác — để báo tin. */
export type AddedMember = { userId: string; role: TaskMemberRole }

export async function createTask(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<{ id: string; added: AddedMember[] }> {
  if (!canAssignTasks(ctx)) throw new ForbiddenError()
  const data = parse(taskSchema, input)
  const members = splitMembers(data.assigneeIds, data.followerIds)
  await assertActiveUsers(db, members.assignee, 'assigneeIds')
  await assertActiveUsers(db, members.follower, 'followerIds')
  await assertTaskFacility(db, ctx, data.facilityId)
  const places = await normalizeTaskPlaces(db, data.facilityId, data.places)
  const createdAt = data.assignedOn ? backdated(data.assignedOn, new Date(), 'assignedOn', 'Ngày giao') : undefined
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(tasks)
      .values({ ...taskColumns(data, places), assignerId: ctx.userId, ...(createdAt ? { createdAt } : {}) })
      .returning()
    await writeMembers(tx, row.id, members)
    await writeTaskPlaces(tx, row.id, places)
    if (data.contactIds?.length) await linkContacts(tx, ctx, row.id, data.contactIds)
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'task',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Giao việc: ${row.title}`,
      after: { ...row, members },
    })
    return { id: row.id, added: addedMembers(noMembers(), members).filter((m) => m.userId !== ctx.userId) }
  })
}

export async function updateTask(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<{ added: AddedMember[] }> {
  const { task: before, members: beforeMembers } = await loadVisible(db, ctx, id)
  if (!canManageAsMember(ctx, beforeMembers)) throw new ForbiddenError()
  const data = parse(taskSchema, input)
  const members = splitMembers(data.assigneeIds, data.followerIds)
  await assertActiveUsers(db, members.assignee, 'assigneeIds', beforeMembers.assignee)
  await assertActiveUsers(db, members.follower, 'followerIds', beforeMembers.follower)
  if (data.facilityId !== before.facilityId) await assertTaskFacility(db, ctx, data.facilityId)
  const places = await normalizeTaskPlaces(db, data.facilityId, data.places)
  const createdAt =
    data.assignedOn && data.assignedOn !== todayVN(before.createdAt)
      ? backdated(data.assignedOn, before.createdAt, 'assignedOn', 'Ngày giao')
      : undefined
  await db.transaction(async (tx) => {
    const [after] = await tx
      .update(tasks)
      .set({ ...taskColumns(data, places), ...(createdAt ? { createdAt } : {}), updatedAt: new Date() })
      .where(eq(tasks.id, id))
      .returning()
    await writeMembers(tx, id, members)
    await writeTaskPlaces(tx, id, places)
    if (data.contactIds) await linkContacts(tx, ctx, id, data.contactIds)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'task',
      entityId: id,
      facilityId: after.facilityId ?? undefined,
      summary: `Sửa công việc: ${after.title}`,
      before: { ...before, members: beforeMembers },
      after: { ...after, members },
    })
  })
  return { added: addedMembers(beforeMembers, members).filter((m) => m.userId !== ctx.userId) }
}

/** Trả trạng thái cũ và mới khi có đổi thật, để báo tin. */
export async function setTaskStatus(
  db: DB,
  ctx: AccessContext,
  id: string,
  status: unknown,
): Promise<{ from: TaskStatus; to: TaskStatus } | null> {
  const next = parse(z.enum(TASK_STATUSES), status)
  const { task: before, members } = await loadVisible(db, ctx, id)
  if (!canManageAsMember(ctx, members)) throw new ForbiddenError()
  if (before.status === next) return null
  await db.transaction(async (tx) => {
    await tx
      .update(tasks)
      .set({ status: next, completedAt: next === 'done' ? new Date() : null, updatedAt: new Date() })
      .where(eq(tasks.id, id))
    await tx.insert(taskComments).values({
      taskId: id,
      authorId: ctx.userId,
      kind: 'status',
      body: `${TASK_STATUS_LABELS[before.status as TaskStatus] ?? before.status} → ${TASK_STATUS_LABELS[next]}`,
    })
  })
  return { from: before.status as TaskStatus, to: next }
}

export async function deleteTask(db: DB, ctx: AccessContext, id: string): Promise<void> {
  const { task: before, members } = await loadVisible(db, ctx, id)
  if (!canManageAsMember(ctx, members)) throw new ForbiddenError()
  await linkContacts(db, ctx, id, [])
  await db.delete(tasks).where(eq(tasks.id, id))
  await recordAudit(db, ctx, {
    action: 'delete',
    entity: 'task',
    entityId: id,
    facilityId: before.facilityId ?? undefined,
    summary: `Xoá công việc: ${before.title}`,
    before: { ...before, members },
  })
}

const placeDoneSchema = z.object({ placeId: z.uuid(), done: z.boolean() })

/** Tick xong hoặc bỏ tick một vị trí của công việc. Không tự đổi trạng thái việc. */
export async function setTaskPlaceDone(db: DB, ctx: AccessContext, input: unknown): Promise<Place> {
  const { placeId, done } = parse(placeDoneSchema, input)
  return db.transaction(async (tx) => {
    const [place] = await tx.select().from(taskPlaces).where(eq(taskPlaces.id, placeId))
    if (!place) throw new NotFoundError()
    const { task, members } = await loadVisible(tx, ctx, place.taskId)
    if (!canManageAsMember(ctx, members)) throw new ForbiddenError()
    await tx
      .update(taskPlaces)
      .set({ doneAt: done ? new Date() : null, doneBy: done ? ctx.userId : null })
      .where(eq(taskPlaces.id, placeId))
    await tx.update(tasks).set({ updatedAt: new Date() }).where(eq(tasks.id, task.id))
    const updated = (await placesOf(tx, [task.id])).get(task.id)?.find((p) => p.id === placeId)
    if (!updated) throw new NotFoundError()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'task',
      entityId: task.id,
      facilityId: task.facilityId ?? undefined,
      summary: `${updated.label} ${done ? 'đã xong' : 'bỏ đánh dấu xong'}: ${task.title}`,
    })
    return updated
  })
}

export type TaskPhoto = { id: string; name: string }

/** Ảnh của công việc, gồm cả ảnh đính trong trao đổi. */
export async function listTaskPhotos(db: DB, ctx: AccessContext, taskId: string): Promise<TaskPhoto[]> {
  await loadVisible(db, ctx, taskId)
  return (await listFiles(db, ctx, 'task_photo', taskId)).map((f) => ({ id: f.id, name: f.name }))
}

export type TaskComment = {
  id: string
  kind: 'message' | 'status'
  authorName: string
  body: string
  mentions: { id: string; name: string }[]
  photos: TaskPhoto[]
  createdAt: string
  mine: boolean
}

/** Ảnh công việc còn tồn tại trong số id đưa vào (ảnh đã xoá hoặc của việc khác bị bỏ). */
async function taskPhotos(db: Pick<DB, 'select'>, taskId: string, ids: string[]): Promise<TaskPhoto[]> {
  if (ids.length === 0) return []
  return db
    .select({ id: files.id, name: files.name })
    .from(files)
    .where(
      and(
        inArray(files.id, ids),
        eq(files.ownerType, 'task_photo'),
        eq(files.ownerId, taskId),
        isNotNull(files.confirmedAt),
        isNull(files.deletionRequestedAt),
      ),
    )
}

export async function listTaskComments(db: DB, ctx: AccessContext, taskId: string): Promise<TaskComment[]> {
  await loadVisible(db, ctx, taskId)
  const rows = await db
    .select()
    .from(taskComments)
    .where(eq(taskComments.taskId, taskId))
    .orderBy(taskComments.createdAt)
  const names = await namesOf(
    db,
    rows.flatMap((r) => [r.authorId, ...r.mentionIds]),
  )
  const photos = new Map(
    (await taskPhotos(db, taskId, [...new Set(rows.flatMap((r) => r.photoIds))])).map((p) => [p.id, p]),
  )
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    authorName: names.get(r.authorId) ?? 'Người dùng đã xoá',
    body: r.body,
    mentions: r.mentionIds.flatMap((id) => (names.has(id) ? [{ id, name: names.get(id)! }] : [])),
    photos: r.photoIds.flatMap((id) => (photos.has(id) ? [photos.get(id)!] : [])),
    createdAt: r.createdAt.toISOString(),
    mine: r.authorId === ctx.userId,
  }))
}

/** Người có thể nhắc tên: người thực hiện và người theo dõi đang hoạt động. */
async function mentionableFor(db: Pick<DB, 'select'>, members: Members) {
  const ids = [...members.assignee, ...members.follower]
  if (ids.length === 0) return []
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(and(eq(userProfiles.isActive, true), inArray(userProfiles.id, ids)))
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

export async function listTaskMentionable(db: DB, ctx: AccessContext, taskId: string): Promise<TaskAssignee[]> {
  const { members } = await loadVisible(db, ctx, taskId)
  return (await mentionableFor(db, members)).filter((u) => u.id !== ctx.userId)
}

/** Trao đổi: mọi người tham gia việc, kể cả người theo dõi. */
export async function addTaskComment(
  db: DB,
  ctx: AccessContext,
  taskId: string,
  input: unknown,
): Promise<{ id: string }> {
  const { members } = await loadVisible(db, ctx, taskId)
  const { body, mentionIds, photoIds } = parse(commentSchema, input)
  const photos = await taskPhotos(db, taskId, photoIds)
  if (!body && photos.length === 0) {
    const message = 'Nhập nội dung trao đổi'
    throw new ValidationError(message, { body: message })
  }
  const allowed = new Set((await mentionableFor(db, members)).map((u) => u.id))
  const mentions = [...new Set(mentionIds)].filter((id) => allowed.has(id) && id !== ctx.userId)
  const [row] = await db
    .insert(taskComments)
    .values({ taskId, authorId: ctx.userId, body, mentionIds: mentions, photoIds: photos.map((p) => p.id) })
    .returning()
  return { id: row.id }
}

/** Ảnh công việc: người có tên xem và thêm được; người thực hiện (hoặc admin có tên) xoá được. */
export function registerTaskFileOwner() {
  registerOwnerResolver('task_photo', async (db, id) => {
    const task = await loadTask(db, id)
    const members = (await membersOf(db, [id])).get(id)!
    return {
      facilityId: task.facilityId,
      allows: (ctx, write) => {
        if (roleIn(members, ctx.userId)) return true
        return (
          write &&
          task.assignerId === ctx.userId &&
          Date.now() - task.recordedAt.getTime() < CREATOR_UPLOAD_MS &&
          canAssignTasks(ctx)
        )
      },
      allowsDelete: (ctx) => canManageAsMember(ctx, members),
    }
  })
}

registerContactEntityResolver('task', async (db, ids, ctx) => {
  const rows = await db
    .select({ id: tasks.id, title: tasks.title, createdAt: tasks.createdAt })
    .from(tasks)
    .where(
      and(
        inArray(tasks.id, ids),
        sql`exists (select 1 from ${taskMembers} where ${taskMembers.taskId} = ${tasks.id} and ${taskMembers.userId} = ${ctx.userId})`,
      ),
    )
  return new Map(rows.map((r) => [r.id, { title: r.title, sub: dayVN(r.createdAt), href: `/tasks?open=${r.id}` }]))
})
