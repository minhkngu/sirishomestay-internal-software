import { and, desc, eq, inArray } from 'drizzle-orm'
import { auditLogs, userProfiles } from '@/db'
import { assertCan, facilityScope } from '@/domain/access'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'

export type AuditEvent = {
  action: 'create' | 'update' | 'delete' | 'import'
  entity: string
  summary: string
  entityId?: string
  facilityId?: string
  before?: unknown
  after?: unknown
}

/** Ghi nhật ký thao tác. Truyền `tx` để ghi cùng transaction với thao tác ghi dữ liệu. */
export async function recordAudit(db: Pick<DB, 'insert'>, ctx: AccessContext, e: AuditEvent): Promise<void> {
  await db.insert(auditLogs).values({
    userId: ctx.userId,
    action: e.action,
    entity: e.entity,
    summary: e.summary,
    entityId: e.entityId ?? null,
    facilityId: e.facilityId ?? null,
    before: e.before ?? null,
    after: e.after ?? null,
  })
}

/** Ghi nhiều dòng nhật ký bằng một câu lệnh (thao tác hàng loạt). */
export async function recordAuditBatch(
  db: Pick<DB, 'insert'>,
  ctx: AccessContext,
  events: AuditEvent[],
): Promise<void> {
  if (!events.length) return
  await db.insert(auditLogs).values(
    events.map((e) => ({
      userId: ctx.userId,
      action: e.action,
      entity: e.entity,
      summary: e.summary,
      entityId: e.entityId ?? null,
      facilityId: e.facilityId ?? null,
      before: e.before ?? null,
      after: e.after ?? null,
    })),
  )
}

export type AuditFilter = { userId?: string; entity?: string; facilityId?: string; limit?: number; all?: boolean }

export async function listAuditUsers(db: Pick<DB, 'select'>, ctx: AccessContext) {
  assertCan(ctx, 'audit')
  const scope = facilityScope(ctx)
  const actors = db.select({ id: auditLogs.userId }).from(auditLogs)
  const condition =
    scope === 'all' ? undefined : inArray(userProfiles.id, actors.where(inArray(auditLogs.facilityId, scope)))
  return db
    .select({ id: userProfiles.id, fullName: userProfiles.fullName })
    .from(userProfiles)
    .where(condition)
    .orderBy(userProfiles.fullName)
}

/** Nhật ký thao tác (mới nhất trước); chỉ nhóm `audit` xem được. */
export async function listAuditLogs(db: Pick<DB, 'select'>, ctx: AccessContext, f: AuditFilter) {
  assertCan(ctx, 'audit')
  const scope = facilityScope(ctx)
  const conds = scope === 'all' ? [] : [inArray(auditLogs.facilityId, scope)]
  if (f.userId) conds.push(eq(auditLogs.userId, f.userId))
  if (f.entity) conds.push(eq(auditLogs.entity, f.entity))
  if (f.facilityId) conds.push(eq(auditLogs.facilityId, f.facilityId))
  const query = db
    .select()
    .from(auditLogs)
    .where(and(...conds))
    .orderBy(desc(auditLogs.createdAt))
  return f.all ? query : query.limit(f.limit ?? 200)
}
