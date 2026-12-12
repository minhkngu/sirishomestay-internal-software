import { and, desc, eq, inArray, or } from 'drizzle-orm'
import { z } from 'zod'
import { facilities, taskComments, tasks, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import {
  TASK_COMMENT_MAX_LENGTH,
  TASK_PRIORITIES,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
  type TaskStatus,
} from '../../domain/constants'

type Task = typeof tasks.$inferSelect

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tiêu đề công việc').max(200, 'Tối đa 200 ký tự'),
  description: z.string().trim().max(4000, 'Tối đa 4000 ký tự').default(''),
  assigneeId: z.uuid('Chọn người thực hiện'),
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
const isParticipant = (ctx: AccessContext, t: Pick<Task, 'assignerId' | 'assigneeId'>) =>
  ctx.isAdmin || t.assignerId === ctx.userId || t.assigneeId === ctx.userId
/** Sửa nội dung, xoá: người giao hoặc admin. */
const canManage = (ctx: AccessContext, t: Pick<Task, 'assignerId'>) => ctx.isAdmin || t.assignerId === ctx.userId

export type TaskItem = {
  id: string
  title: string
  description: string
  assignerId: string
  assignerName: string
  assigneeId: string
  assigneeName: string
  dueOn: string | null
  priority: string
  status: TaskStatus
  facilityId: string | null
  facilityName: string | null
  completedAt: string | null
  createdAt: string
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
/** Người không liên quan không biết công việc tồn tại. */
async function loadVisible(db: Pick<DB, 'select'>, ctx: AccessContext, id: string): Promise<Task> {
  const row = await loadTask(db, id)
  if (!isParticipant(ctx, row)) throw new NotFoundError()
  return row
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
  const names = await namesOf(
    db,
    rows.flatMap((r) => [r.assignerId, r.assigneeId]),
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
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    assignerId: r.assignerId,
    assignerName: names.get(r.assignerId) ?? 'Người dùng đã xoá',
    assigneeId: r.assigneeId,
    assigneeName: names.get(r.assigneeId) ?? 'Người dùng đã xoá',
    dueOn: r.dueOn,
    priority: r.priority,
    status: r.status as TaskStatus,
    facilityId: r.facilityId,
    facilityName: r.facilityId ? (facilityNames.get(r.facilityId) ?? null) : null,
    completedAt: r.completedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    canEdit: canManage(ctx, r),
    canSetStatus: isParticipant(ctx, r),
  }))
}

/** Admin thấy mọi việc; người khác thấy việc mình được giao hoặc mình đã giao. Mới giao trước. */
export async function listTasks(db: DB, ctx: AccessContext): Promise<TaskItem[]> {
  const rows = await db
    .select()
    .from(tasks)
    .where(ctx.isAdmin ? undefined : or(eq(tasks.assigneeId, ctx.userId), eq(tasks.assignerId, ctx.userId)))
    .orderBy(desc(tasks.createdAt))
  return toItems(db, ctx, rows)
}

export async function getTask(db: DB, ctx: AccessContext, id: string): Promise<TaskItem> {
  const row = await loadVisible(db, ctx, id)
  return (await toItems(db, ctx, [row]))[0]
}

export type TaskAssignee = { id: string; name: string }
/** Người có thể nhận việc: mọi tài khoản đang hoạt động. Chỉ người giao việc mới cần danh sách này. */
export async function listTaskAssignees(db: DB, ctx: AccessContext): Promise<TaskAssignee[]> {
  if (!canAssignTasks(ctx)) throw new ForbiddenError()
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.isActive, true))
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

async function assertAssignee(db: Pick<DB, 'select'>, id: string) {
  const [u] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .where(and(eq(userProfiles.id, id), eq(userProfiles.isActive, true)))
  if (!u) throw new ValidationError('Người thực hiện không hợp lệ', { assigneeId: 'Người thực hiện không hợp lệ' })
}

async function assertTaskFacility(db: Pick<DB, 'select'>, ctx: AccessContext, facilityId: string | null) {
  if (!facilityId) return
  if (!ctx.isAdmin && !ctx.facilityIds.has(facilityId)) throw new NotFoundError()
  const [f] = await db.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, facilityId))
  if (!f) throw new NotFoundError()
}

export async function createTask(db: DB, ctx: AccessContext, input: unknown): Promise<{ id: string }> {
  if (!canAssignTasks(ctx)) throw new ForbiddenError()
  const data = parse(taskSchema, input)
  await assertAssignee(db, data.assigneeId)
  await assertTaskFacility(db, ctx, data.facilityId)
  const [row] = await db
    .insert(tasks)
    .values({ ...data, assignerId: ctx.userId })
    .returning()
  await recordAudit(db, ctx, {
    action: 'create',
    entity: 'task',
    entityId: row.id,
    facilityId: row.facilityId ?? undefined,
    summary: `Giao việc: ${row.title}`,
    after: row,
  })
  return { id: row.id }
}

export async function updateTask(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<void> {
  const before = await loadVisible(db, ctx, id)
  if (!canManage(ctx, before)) throw new ForbiddenError()
  const data = parse(taskSchema, input)
  if (data.assigneeId !== before.assigneeId) await assertAssignee(db, data.assigneeId)
  if (data.facilityId !== before.facilityId) await assertTaskFacility(db, ctx, data.facilityId)
  const [after] = await db
    .update(tasks)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(tasks.id, id))
    .returning()
  await recordAudit(db, ctx, {
    action: 'update',
    entity: 'task',
    entityId: id,
    facilityId: after.facilityId ?? undefined,
    summary: `Sửa công việc: ${after.title}`,
    before,
    after,
  })
}

export async function setTaskStatus(db: DB, ctx: AccessContext, id: string, status: unknown): Promise<void> {
  const next = parse(z.enum(TASK_STATUSES), status)
  const before = await loadVisible(db, ctx, id)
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
  const before = await loadVisible(db, ctx, id)
  if (!canManage(ctx, before)) throw new ForbiddenError()
  await db.delete(tasks).where(eq(tasks.id, id))
  await recordAudit(db, ctx, {
    action: 'delete',
    entity: 'task',
    entityId: id,
    facilityId: before.facilityId ?? undefined,
    summary: `Xoá công việc: ${before.title}`,
    before,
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

/** Người có thể nhắc tên: người giao, người thực hiện và admin đang hoạt động, trừ chính mình. */
async function mentionableFor(db: Pick<DB, 'select'>, task: Task) {
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(
      and(
        eq(userProfiles.isActive, true),
        or(eq(userProfiles.isAdmin, true), inArray(userProfiles.id, [task.assignerId, task.assigneeId])),
      ),
    )
  return rows.sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

export async function listTaskMentionable(db: DB, ctx: AccessContext, taskId: string): Promise<TaskAssignee[]> {
  const task = await loadVisible(db, ctx, taskId)
  return (await mentionableFor(db, task)).filter((u) => u.id !== ctx.userId)
}

export async function addTaskComment(
  db: DB,
  ctx: AccessContext,
  taskId: string,
  input: unknown,
): Promise<{ id: string }> {
  const task = await loadVisible(db, ctx, taskId)
  const { body, mentionIds } = parse(commentSchema, input)
  const allowed = new Set((await mentionableFor(db, task)).map((u) => u.id))
  const mentions = [...new Set(mentionIds)].filter((id) => allowed.has(id) && id !== ctx.userId)
  const [row] = await db
    .insert(taskComments)
    .values({ taskId, authorId: ctx.userId, body, mentionIds: mentions })
    .returning()
  return { id: row.id }
}
