import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { auditLogs, userProfiles } from '@/db'
import { assertCan, canView, facilityScope } from '@/domain/access'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { requiredViewPermissionsForPath } from './telegram/share'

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

export type RecordAuditChange = {
  field: string
  before: string
  after: string
}

export type RecordAuditHistoryItem = {
  id: string
  action: 'create' | 'update' | 'delete' | 'import'
  entity: string
  summary: string
  actorName: string
  createdAt: string
  changes: RecordAuditChange[]
}

const SKIP_DIFF_KEYS = new Set([
  'id',
  'createdAt',
  'created_at',
  'updatedAt',
  'updated_at',
  'createdBy',
  'created_by',
  'revision',
  'telegramMessages',
  'telegram_messages',
  'isDemo',
  'is_demo',
])

const FIELD_LABELS: Record<string, string> = {
  name: 'Tên',
  title: 'Tiêu đề',
  code: 'Mã',
  status: 'Trạng thái',
  amount: 'Số tiền',
  expectedPrice: 'Tổng chi phí',
  quantity: 'Số lượng',
  unit: 'Đơn vị',
  price: 'Đơn giá',
  defaultPrice: 'Giá tham khảo',
  method: 'Phương thức',
  note: 'Ghi chú',
  payee: 'Người nhận',
  phone: 'Điện thoại',
  email: 'Email',
  fullName: 'Họ tên',
  companyName: 'Tên công ty',
  brand: 'Hãng',
  model: 'Model',
  category: 'Loại',
  categoryId: 'Danh mục',
  facilityId: 'Cơ sở',
  roomId: 'Phòng',
  date: 'Ngày',
  occurredOn: 'Ngày phát sinh',
  paidOn: 'Ngày chi',
  receivedOn: 'Ngày nhận',
  isActive: 'Đang hoạt động',
  returnReason: 'Lý do từ chối',
  bankName: 'Ngân hàng',
  bankAccount: 'Số tài khoản',
  bankAccountName: 'Chủ tài khoản',
}

function formatDiffValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Có' : 'Không'
  if (typeof v === 'number') return v.toLocaleString('vi-VN')
  if (typeof v === 'string') return v
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}

function computeChanges(before: unknown, after: unknown): RecordAuditChange[] {
  const b = before && typeof before === 'object' && !Array.isArray(before) ? (before as Record<string, unknown>) : null
  const a = after && typeof after === 'object' && !Array.isArray(after) ? (after as Record<string, unknown>) : null
  if (!b && !a) return []
  const keys = new Set([...(b ? Object.keys(b) : []), ...(a ? Object.keys(a) : [])])
  const changes: RecordAuditChange[] = []
  for (const key of keys) {
    if (SKIP_DIFF_KEYS.has(key)) continue
    const bv = b?.[key]
    const av = a?.[key]
    const bs = formatDiffValue(bv)
    const as = formatDiffValue(av)
    if (b && a && bs === as) continue
    if (!b && (av === null || av === undefined || av === '')) continue
    changes.push({
      field: FIELD_LABELS[key] ?? key,
      before: b ? bs : '—',
      after: a ? as : '—',
    })
  }
  return changes.slice(0, 20)
}

/** Lịch sử tạo/chỉnh sửa của một bản ghi theo `entityId`, kiểm tra quyền xem theo trang & cơ sở. */
export async function listEntityAuditLogs(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  entityId: string,
  path?: string,
): Promise<RecordAuditHistoryItem[]> {
  if (!z.uuid().safeParse(entityId).success) {
    throw new ValidationError('Mã bản ghi không hợp lệ')
  }
  const required = requiredViewPermissionsForPath(path)
  if (required.length > 0 && !ctx.isAdmin && !canView(ctx, 'audit') && !required.some((p) => canView(ctx, p))) {
    throw new ForbiddenError('Bạn không có quyền xem lịch sử mục này')
  }

  const scope = facilityScope(ctx)
  const rows = await db
    .select({
      log: auditLogs,
      actorName: userProfiles.fullName,
    })
    .from(auditLogs)
    .leftJoin(userProfiles, eq(userProfiles.id, auditLogs.userId))
    .where(eq(auditLogs.entityId, entityId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(50)

  return rows
    .filter((r) => scope === 'all' || !r.log.facilityId || scope.includes(r.log.facilityId))
    .map((r) => ({
      id: r.log.id,
      action: r.log.action as RecordAuditHistoryItem['action'],
      entity: r.log.entity,
      summary: r.log.summary,
      actorName: r.actorName || 'Hệ thống',
      createdAt: r.log.createdAt.toISOString(),
      changes: computeChanges(r.log.before, r.log.after),
    }))
}
