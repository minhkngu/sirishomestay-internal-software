import { and, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { facilities, rooms, taskComments, taskMembers, tasks, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import {
  TASK_COMMENT_MAX_LENGTH,
  TASK_MAX_MEMBERS_PER_ROLE,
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
  priority: z.enum(TASK_PRIORITIES).default('normal'),
  facilityId: z
    .uuid()
    .nullish()
    .transform((v) => v || null),
  roomId: z
    .uuid()
    .nullish()
    .transform((v) => v || null),
  locationArea: z.string().trim().max(200, 'Tối đa 200 ký tự').default(''),
})

const commentSchema = z.object({
  body: z.string().trim().min(1, 'Nhập nội dung trao đổi').max(TASK_COMMENT_MAX_LENGTH, 'Tối đa 2000 ký tự'),
  mentionIds: z.array(z.uuid()).max(10).default([]),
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

type Members = Record<TaskMemberRole, string[]>
const noMembers = (): Members => ({ assignee: [], follower: [] })

/** Vai trò của người dùng trong việc (người giao tính như người thực hiện); admin không có vai trò riêng. */
function roleOf(ctx: AccessContext, t: Pick<Task, 'assignerId'>, m: Members): TaskMemberRole | 'assigner' | null {
  if (t.assignerId === ctx.userId) return 'assigner'
  return (['assignee', 'follower'] as const).find((r) => m[r].includes(ctx.userId)) ?? null
}
/** Xem và trao đổi: từ người theo dõi trở lên, người giao và admin. */
const isParticipant = (ctx: AccessContext, t: Pick<Task, 'assignerId'>, m: Members) =>
  ctx.isAdmin || roleOf(ctx, t, m) !== null
/** Sửa nội dung, đổi người, xoá, đổi trạng thái: người giao, người thực hiện hoặc admin. Người theo dõi chỉ xem và trao đổi. */
const canManage = (ctx: AccessContext, t: Pick<Task, 'assignerId'>, m: Members) =>
  ctx.isAdmin || t.assignerId === ctx.userId || m.assignee.includes(ctx.userId)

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
  roomId: string | null
  /** Nơi làm: "Phòng 101", tên vị trí khu chung, hoặc trống khi chưa chọn. */
  placeLabel: string
  locationArea: string
  completedAt: string | null
  createdAt: string
  /** Vai trò của người đang xem trong việc này (null với admin không tham gia). */
  myRole: TaskMemberRole | 'assigner' | null
  canEdit: boolean
  /** Đổi trạng thái: người thực hiện, người giao hoặc admin. */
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

/** Người không liên quan không biết công việc tồn tại. */
async function loadVisible(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  id: string,
): Promise<{ task: Task; members: Members }> {
  const task = await loadTask(db, id)
  const members = (await membersOf(db, [id])).get(id)!
  if (!isParticipant(ctx, task, members)) throw new NotFoundError()
  return { task, members }
}

async function namesOf(db: Pick<DB, 'select'>, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(inArray(userProfiles.id, [...new Set(ids)]))
  return new Map(rows.map((r) => [r.id, r.name]))
}

async function toItems(db: Pick<DB, 'select'>, ctx: AccessContext, rows: Task[]): Promise<TaskItem[]> {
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
  const roomIds = [...new Set(rows.flatMap((r) => (r.roomId ? [r.roomId] : [])))]
  const roomCodes = new Map(
    roomIds.length === 0
      ? []
      : (await db.select({ id: rooms.id, code: rooms.code }).from(rooms).where(inArray(rooms.id, roomIds))).map((r) => [
          r.id,
          r.code,
        ]),
  )
  const people = (ids: string[]): TaskPerson[] => ids.map((id) => ({ id, name: names.get(id) ?? 'Người dùng đã xoá' }))
  return rows.map((r) => {
    const m = members.get(r.id)!
    const roomCode = r.roomId ? roomCodes.get(r.roomId) : undefined
    const role = roleOf(ctx, r, m)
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
      roomId: r.roomId,
      placeLabel: roomCode ? `Phòng ${roomCode}` : r.locationArea,
      locationArea: r.locationArea,
      completedAt: r.completedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      myRole: role,
      canEdit: canManage(ctx, r, m),
      canSetStatus: canManage(ctx, r, m),
    }
  })
}

/** Admin thấy mọi việc; người khác thấy việc mình giao hoặc được đưa vào (thực hiện, theo dõi). Mới giao trước. */
export async function listTasks(db: DB, ctx: AccessContext): Promise<TaskItem[]> {
  const rows = await db
    .select()
    .from(tasks)
    .where(
      ctx.isAdmin
        ? undefined
        : or(
            eq(tasks.assignerId, ctx.userId),
            sql`exists (select 1 from ${taskMembers} where ${taskMembers.taskId} = ${tasks.id} and ${taskMembers.userId} = ${ctx.userId})`,
          ),
    )
    .orderBy(desc(tasks.createdAt))
  return toItems(db, ctx, rows)
}

export async function getTask(db: DB, ctx: AccessContext, id: string): Promise<TaskItem> {
  const { task } = await loadVisible(db, ctx, id)
  return (await toItems(db, ctx, [task]))[0]
}

/** Có ít nhất một việc mà người này là người giao hoặc người thực hiện (sửa được dù không có quyền Giao việc). */
async function managesAnyTask(db: Pick<DB, 'select'>, ctx: AccessContext): Promise<boolean> {
  const [row] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      or(
        eq(tasks.assignerId, ctx.userId),
        sql`exists (select 1 from ${taskMembers} where ${taskMembers.taskId} = ${tasks.id} and ${taskMembers.userId} = ${ctx.userId} and ${taskMembers.role} = 'assignee')`,
      ),
    )
    .limit(1)
  return !!row
}

export type TaskAssignee = TaskPerson
/** Người có thể đưa vào việc: mọi tài khoản đang hoạt động. Chỉ người sửa được việc (giao việc, người giao, người thực hiện) mới cần danh sách này. */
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

/** Nơi làm: phòng hoặc vị trí khu chung chỉ chọn được sau khi đã chọn cơ sở, và phòng phải thuộc cơ sở đó. */
async function assertTaskPlace(
  db: Pick<DB, 'select'>,
  data: { facilityId: string | null; roomId: string | null; locationArea: string },
) {
  if (!data.roomId && !data.locationArea) return
  if (!data.facilityId) {
    throw new ValidationError('Chọn cơ sở trước khi chọn vị trí', { facilityId: 'Chọn cơ sở trước khi chọn vị trí' })
  }
  if (data.roomId) {
    const [room] = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(and(eq(rooms.id, data.roomId), eq(rooms.facilityId, data.facilityId)))
    if (!room)
      throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không thuộc cơ sở đã chọn' })
  }
}

type TaskInput = z.infer<typeof taskSchema>
/** Mỗi người chỉ giữ một vai trò trong một việc; chọn trùng là lỗi nhập. */
function splitMembers(data: TaskInput): Members {
  const members: Members = {
    assignee: [...new Set(data.assigneeIds)],
    follower: [...new Set(data.followerIds)],
  }
  const all = [...members.assignee, ...members.follower]
  if (new Set(all).size !== all.length) {
    throw new ValidationError('Mỗi người chỉ giữ một vai trò trong công việc', {
      followerIds: 'Mỗi người chỉ giữ một vai trò trong công việc',
    })
  }
  return members
}

async function writeMembers(db: Pick<DB, 'insert' | 'delete'>, taskId: string, members: Members) {
  await db.delete(taskMembers).where(eq(taskMembers.taskId, taskId))
  const values = (Object.keys(members) as TaskMemberRole[]).flatMap((role) =>
    members[role].map((userId) => ({ taskId, userId, role })),
  )
  if (values.length > 0) await db.insert(taskMembers).values(values)
}

function taskColumns(data: TaskInput) {
  // Chọn phòng thì không giữ tên vị trí khu chung; người tham gia nằm ở bảng riêng.
  return {
    title: data.title,
    description: data.description,
    dueOn: data.dueOn,
    priority: data.priority,
    facilityId: data.facilityId,
    roomId: data.roomId,
    locationArea: data.roomId ? '' : data.locationArea,
  }
}

export async function createTask(db: DB, ctx: AccessContext, input: unknown): Promise<{ id: string }> {
  if (!canAssignTasks(ctx)) throw new ForbiddenError()
  const data = parse(taskSchema, input)
  const members = splitMembers(data)
  await assertActiveUsers(db, members.assignee, 'assigneeIds')
  await assertActiveUsers(db, members.follower, 'followerIds')
  await assertTaskFacility(db, ctx, data.facilityId)
  await assertTaskPlace(db, data)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(tasks)
      .values({ ...taskColumns(data), assignerId: ctx.userId })
      .returning()
    await writeMembers(tx, row.id, members)
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'task',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Giao việc: ${row.title}`,
      after: { ...row, members },
    })
    return { id: row.id }
  })
}

export async function updateTask(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<void> {
  const { task: before, members: beforeMembers } = await loadVisible(db, ctx, id)
  if (!canManage(ctx, before, beforeMembers)) throw new ForbiddenError()
  const data = parse(taskSchema, input)
  const members = splitMembers(data)
  await assertActiveUsers(db, members.assignee, 'assigneeIds', beforeMembers.assignee)
  await assertActiveUsers(db, members.follower, 'followerIds', beforeMembers.follower)
  if (data.facilityId !== before.facilityId) await assertTaskFacility(db, ctx, data.facilityId)
  if (
    data.facilityId !== before.facilityId ||
    data.roomId !== before.roomId ||
    data.locationArea !== before.locationArea
  )
    await assertTaskPlace(db, data)
  await db.transaction(async (tx) => {
    const [after] = await tx
      .update(tasks)
      .set({ ...taskColumns(data), updatedAt: new Date() })
      .where(eq(tasks.id, id))
      .returning()
    await writeMembers(tx, id, members)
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
}

export async function setTaskStatus(db: DB, ctx: AccessContext, id: string, status: unknown): Promise<void> {
  const next = parse(z.enum(TASK_STATUSES), status)
  const { task: before, members } = await loadVisible(db, ctx, id)
  if (!canManage(ctx, before, members)) throw new ForbiddenError()
  if (before.status === next) return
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
}

export async function deleteTask(db: DB, ctx: AccessContext, id: string): Promise<void> {
  const { task: before, members } = await loadVisible(db, ctx, id)
  if (!canManage(ctx, before, members)) throw new ForbiddenError()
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

export type TaskComment = {
  id: string
  kind: 'message' | 'status'
  authorName: string
  body: string
  mentions: { id: string; name: string }[]
  createdAt: string
  mine: boolean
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
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    authorName: names.get(r.authorId) ?? 'Người dùng đã xoá',
    body: r.body,
    mentions: r.mentionIds.flatMap((id) => (names.has(id) ? [{ id, name: names.get(id)! }] : [])),
    createdAt: r.createdAt.toISOString(),
    mine: r.authorId === ctx.userId,
  }))
}

/** Người có thể nhắc tên: người giao, mọi người trong việc và admin đang hoạt động. */
async function mentionableFor(db: Pick<DB, 'select'>, task: Task, members: Members) {
  const ids = [task.assignerId, ...members.assignee, ...members.follower]
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(and(eq(userProfiles.isActive, true), or(eq(userProfiles.isAdmin, true), inArray(userProfiles.id, ids))))
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

export async function listTaskMentionable(db: DB, ctx: AccessContext, taskId: string): Promise<TaskAssignee[]> {
  const { task, members } = await loadVisible(db, ctx, taskId)
  return (await mentionableFor(db, task, members)).filter((u) => u.id !== ctx.userId)
}

/** Trao đổi: mọi người tham gia việc, kể cả người theo dõi. */
export async function addTaskComment(
  db: DB,
  ctx: AccessContext,
  taskId: string,
  input: unknown,
): Promise<{ id: string }> {
  const { task, members } = await loadVisible(db, ctx, taskId)
  const { body, mentionIds } = parse(commentSchema, input)
  const allowed = new Set((await mentionableFor(db, task, members)).map((u) => u.id))
  const mentions = [...new Set(mentionIds)].filter((id) => allowed.has(id) && id !== ctx.userId)
  const [row] = await db
    .insert(taskComments)
    .values({ taskId, authorId: ctx.userId, body, mentionIds: mentions })
    .returning()
  return { id: row.id }
}
