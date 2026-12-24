import { and, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { auditLogs, telegramDeliveries, userProfiles } from '@/db'
import { assertCan, canView, facilityScope } from '@/domain/access'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { currentOperationId } from '@/lib/operation'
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
    operationId: currentOperationId(),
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
      operationId: currentOperationId(),
      before: e.before ?? null,
      after: e.after ?? null,
    })),
  )
}

export type AuditFilter = {
  userId?: string
  entity?: string
  facilityId?: string
  /** Mã thao tác hoặc mã bản ghi, gõ đủ hay vài ký tự đầu. */
  code?: string
  limit?: number
  all?: boolean
}

/** Chỉ nhận ký tự của mã để tiền tố không thành ký tự đại diện của LIKE. */
const codePrefix = (code: string) =>
  `${
    code
      .trim()
      .toLowerCase()
      .replace(/[^0-9a-f-]/g, '') || 'x'
  }%`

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
  if (f.code?.trim()) {
    const prefix = codePrefix(f.code)
    conds.push(or(sql`${auditLogs.operationId}::text like ${prefix}`, sql`${auditLogs.entityId}::text like ${prefix}`)!)
  }
  const query = db
    .select()
    .from(auditLogs)
    .where(and(...conds))
    .orderBy(desc(auditLogs.createdAt))
  return f.all ? query : query.limit(f.limit ?? 200)
}

export type DeliveryFilter = { facilityId?: string; code?: string; failedOnly?: boolean }

/** Các lần gửi tin mới nhất trước, trong phạm vi cơ sở của người xem. */
export async function listTelegramDeliveries(db: Pick<DB, 'select'>, ctx: AccessContext, f: DeliveryFilter) {
  assertCan(ctx, 'audit')
  const scope = facilityScope(ctx)
  const conds = scope === 'all' ? [] : [inArray(telegramDeliveries.facilityId, scope)]
  if (f.facilityId) conds.push(eq(telegramDeliveries.facilityId, f.facilityId))
  if (f.code?.trim()) conds.push(sql`${telegramDeliveries.operationId}::text like ${codePrefix(f.code)}`)
  if (f.failedOnly) conds.push(isNotNull(telegramDeliveries.error))
  return db
    .select()
    .from(telegramDeliveries)
    .where(and(...conds))
    .orderBy(desc(telegramDeliveries.createdAt))
    .limit(100)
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

/** Số giấy tờ, tài khoản ngân hàng, nội dung tệp: không trả nguyên văn về trình duyệt. */
const SENSITIVE_KEY = /idnumber|passportnumber|visanumber|taxcode|bankaccount$|accountnumber|base64|dataurl/i

function maskSensitive(value: unknown, key = ''): unknown {
  if (SENSITIVE_KEY.test(key.replace(/_/g, ''))) {
    if (value === null || value === undefined || value === '') return value
    const text = String(value)
    return text.length > 24 ? '••••' : `••••${text.slice(-4)}`
  }
  if (Array.isArray(value)) return value.map((item) => maskSensitive(item))
  if (value && typeof value === 'object' && !(value instanceof Date))
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskSensitive(v, k)]))
  return value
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
    // So trên giá trị thật để thấy có đổi, hiển thị giá trị đã che.
    if (b && a && formatDiffValue(bv) === formatDiffValue(av)) continue
    const bs = formatDiffValue(maskSensitive(bv, key))
    const as = formatDiffValue(maskSensitive(av, key))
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
