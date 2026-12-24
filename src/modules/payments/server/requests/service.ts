import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { facilities, files, paymentRequestEvents, paymentRequests, paymentRequestSources, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { type AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { purgeOwnerFiles, recordAudit, registerOwnerResolver, type StorageAdapter } from '@/modules/platform'
import { getFinanceCashByRequest } from '@/modules/cashbook'
import {
  canAdjustPrice,
  canApprove,
  canAttach,
  canDeleteRequest,
  canEditRequest,
  canResendRequest,
  resendAvailableAt,
  canPay,
  canReturn,
  canSeeBank,
  canSeeRequest,
  canSkipApproval,
  facilityIdsOf,
  paidExpenseRows,
  maskBank,
  type RequestData,
  type RequestStatus,
} from '../../domain/payment-request'
import { getApprovalSettings } from '../settings/service'
import { getSourceStates } from './source-states'
import { buildDraft, type RequestDraft } from './draft'
import { requestInput, returnInput, versionInput } from './schemas'
import { assertStillOwed } from './sources'
import { undoPaidRequest } from './undo'

type Row = typeof paymentRequests.$inferSelect
export type PaymentRequestRow = Omit<Row, 'status' | 'data'> & {
  status: RequestStatus
  data: RequestData
}
const typed = (row: Row) => row as PaymentRequestRow
/** Bản ghi vào nhật ký không mang số tài khoản đầy đủ. */
export const forAudit = (row: Row) => ({ ...row, data: maskBank(typed(row).data) })

/** Khoá dòng phiếu trong transaction; phiếu không được xem coi như không tồn tại. */
export async function lockRequest(tx: DB, ctx: AccessContext, id: string): Promise<PaymentRequestRow> {
  const [row] = await tx.select().from(paymentRequests).where(eq(paymentRequests.id, id)).for('update')
  if (!row || !canSeeRequest(ctx, typed(row))) throw new NotFoundError('Không tìm thấy phiếu')
  return typed(row)
}

export function assertRevision(row: PaymentRequestRow, revision: number) {
  if (row.revision !== revision) throw new ValidationError('Phiếu vừa được sửa, hãy tải lại trang để xem nội dung mới')
}

export async function addRequestEvent(tx: DB, ctx: AccessContext, requestId: string, action: string, note = '') {
  await tx.insert(paymentRequestEvents).values({ requestId, action, note, actorId: ctx.userId })
}

async function holdSources(tx: DB, requestId: string, keys: string[]) {
  if (!keys.length) return
  const held = await tx
    .insert(paymentRequestSources)
    .values(keys.map((sourceKey) => ({ sourceKey, requestId })))
    .onConflictDoNothing()
    .returning()
  if (held.length !== keys.length) throw new ValidationError('Có khoản đã nằm trong một phiếu khác')
}

async function nextCode(tx: DB): Promise<string> {
  // Khoá để hai người lập cùng lúc không nhận trùng mã.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('payment_request_code'))`)
  const [{ n }] = await tx
    .select({ n: sql<number>`coalesce(max(substring(${paymentRequests.code} from 4)::int), 0)::int` })
    .from(paymentRequests)
  return `YC-${String(n + 1).padStart(4, '0')}`
}

type Columns = Omit<RequestDraft, 'sourceKeys' | 'adjusted'>

/** Phần của bản nháp được lưu vào bảng phiếu (khoá khoản gốc nằm ở bảng riêng). */
function columns(draft: RequestDraft): Columns {
  const copy: Partial<RequestDraft> = { ...draft }
  delete copy.sourceKeys
  delete copy.adjusted
  return copy as Columns
}

export async function createRequest(db: DB, ctx: AccessContext, input: unknown): Promise<{ id: string }> {
  const data = parseInput(requestInput, input)
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const draft = await buildDraft(tx, ctx, data)
    const [row] = await tx
      .insert(paymentRequests)
      .values({ ...columns(draft), code: await nextCode(tx), createdBy: ctx.userId })
      .returning()
    await holdSources(tx, row.id, draft.sourceKeys)
    await addRequestEvent(tx, ctx, row.id, 'created', draft.adjusted.join('\n'))
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Lập yêu cầu thanh toán ${row.code}`,
      after: forAudit(row),
    })
    return { id: row.id }
  })
}

/** Sửa phiếu chưa chi (ai sửa được thì xem `canEditRequest`); lưu xong là duyệt lại từ đầu. */
export async function updateRequest(db: DB, ctx: AccessContext, input: unknown): Promise<{ id: string }> {
  const version = parseInput(versionInput, input)
  const data = parseInput(requestInput, input)
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const before = await lockRequest(tx, ctx, version.id)
    if (!canEditRequest(ctx, before))
      throw new ForbiddenError(
        before.status === 'approved'
          ? 'Phiếu đã duyệt không sửa được, hãy xoá rồi lập lại'
          : 'Phiếu này không sửa được nữa',
      )
    assertRevision(before, version.revision)
    await tx.delete(paymentRequestSources).where(eq(paymentRequestSources.requestId, before.id))
    const draft = await buildDraft(tx, ctx, data, before.data)
    const wasApproved = before.status === 'approved'
    const [after] = await tx
      .update(paymentRequests)
      .set({
        ...columns(draft),
        status: 'pending',
        returnReason: '',
        approvedBy: null,
        approvedAt: null,
        revision: before.revision + 1,
        updatedAt: new Date(),
      })
      .where(eq(paymentRequests.id, before.id))
      .returning()
    await holdSources(tx, before.id, draft.sourceKeys)
    const note = [wasApproved ? 'Sửa phiếu đã duyệt' : '', ...draft.adjusted].filter(Boolean)
    await addRequestEvent(tx, ctx, before.id, 'updated', note.join('\n'))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment_request',
      entityId: before.id,
      facilityId: after.facilityId ?? undefined,
      summary: wasApproved
        ? `Sửa yêu cầu thanh toán đã duyệt ${after.code}`
        : `Sửa và gửi lại yêu cầu thanh toán ${after.code}`,
      before: forAudit(before),
      after: forAudit(after),
    })
    return { id: before.id }
  })
}

/** Mỗi khoản hoàn tiền khách phải có ít nhất một ảnh riêng (ảnh tải lên sau khi lưu phiếu nên chỉ kiểm lúc duyệt). */
async function assertRefundPhotos(tx: DB, row: PaymentRequestRow) {
  const refunds = row.data.lines.filter((l) => l.type === 'manual_refund')
  if (!refunds.length) return
  const photos = await tx
    .select({ lineId: sql<string | null>`${files.meta}->>'lineId'` })
    .from(files)
    .where(
      and(
        eq(files.ownerType, 'payment_request'),
        eq(files.ownerId, row.id),
        isNotNull(files.confirmedAt),
        isNull(files.deletionRequestedAt),
      ),
    )
  const have = new Set(photos.map((p) => p.lineId))
  const missing = refunds.find((l) => !l.id || !have.has(l.id))
  if (missing) throw new ValidationError(`${missing.title}: chưa có hình ảnh`)
}

export async function approveRequest(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  await markApproved(db, ctx, input, canApprove)
}

/** `allowed` là quy tắc ai được chuyển phiếu sang Chờ chi: người duyệt, hoặc người không cần duyệt. */
async function markApproved(db: DB, ctx: AccessContext, input: unknown, allowed: typeof canApprove) {
  const data = parseInput(versionInput, input)
  await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, data.id)
    if (row.status !== 'pending') throw new ValidationError('Phiếu đã được xử lý')
    if (!allowed(ctx, row))
      throw new ForbiddenError(
        row.createdBy === ctx.userId ? 'Không tự duyệt phiếu mình lập' : 'Bạn không có quyền duyệt phiếu này',
      )
    assertRevision(row, data.revision)
    for (const line of row.data.lines) await assertStillOwed(tx, line)
    await assertRefundPhotos(tx, row)
    await tx
      .update(paymentRequests)
      .set({ status: 'approved', approvedBy: ctx.userId, approvedAt: new Date(), updatedAt: new Date() })
      .where(eq(paymentRequests.id, row.id))
    await addRequestEvent(tx, ctx, row.id, 'approved')
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Duyệt yêu cầu thanh toán ${row.code}`,
    })
  })
}

/**
 * Phiếu không cần duyệt (xem `canSkipApproval`): lưu xong, lập hay sửa, là vào thẳng Chờ chi. Gọi sau khi ảnh đã
 * tải xong: phiếu còn vướng (khoản hoàn tiền khách thiếu ảnh) thì vẫn chờ duyệt. Trả true khi vừa chuyển.
 */
export async function approveSavedDirectly(db: DB, ctx: AccessContext, id: string): Promise<boolean> {
  const [row] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id))
  if (!row || !canSkipApproval(ctx, typed(row))) return false
  try {
    await markApproved(db, ctx, { id, revision: row.revision }, canSkipApproval)
  } catch (error) {
    if (error instanceof ValidationError) return false
    throw error
  }
  return true
}

/** Từ chối: bắt buộc lý do, phiếu về "Từ chối" để người lập sửa và gửi lại. */
export async function returnRequest(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(returnInput, input)
  await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, data.id)
    if (row.status !== 'pending' && row.status !== 'approved') throw new ValidationError('Phiếu đã được xử lý')
    if (!canReturn(ctx, row)) throw new ForbiddenError('Bạn không có quyền từ chối phiếu này')
    assertRevision(row, data.revision)
    await tx
      .update(paymentRequests)
      .set({
        status: 'returned',
        returnReason: data.reason,
        approvedBy: null,
        approvedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(paymentRequests.id, row.id))
    await addRequestEvent(tx, ctx, row.id, 'returned', data.reason)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Từ chối yêu cầu thanh toán ${row.code}: ${data.reason}`,
    })
  })
}

/** Xoá phiếu chưa chi (người gửi hoặc quản trị). Trả lại phiếu vừa xoá để cập nhật tin Telegram. */
export async function deleteRequest(
  db: DB,
  ctx: AccessContext,
  storage: StorageAdapter,
  id: string,
  /** Chỉ dùng khi xoá phiếu đã chi: true là hoàn các khoản đã ghi, false là giữ nguyên chúng. */
  refund = true,
): Promise<PaymentRequestRow> {
  const removed = await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, id)
    if (!canDeleteRequest(ctx, row))
      throw new ForbiddenError(
        row.status === 'paid'
          ? 'Phiếu đã chi, chỉ quản trị viên hoặc người có quyền Tài chính nội bộ xoá được'
          : 'Chỉ người gửi xoá được phiếu',
      )
    if (row.status === 'paid') {
      await undoPaidRequest(
        tx,
        ctx,
        { id: row.id, code: row.code, lines: row.data.lines, expenses: paidExpenseRows(row.data) },
        refund,
        // Quyền xoá phiếu đã chi đã kiểm ở trên, không đòi thêm quyền Chi tiền hay Quỹ tiền mặt để hoàn tác.
        { skipExpensePermission: true, skipAdvancePermission: true },
      )
    }
    if (row.status !== 'paid' || refund) {
      await tx.delete(paymentRequestSources).where(eq(paymentRequestSources.requestId, row.id))
    }
    await tx.delete(paymentRequests).where(eq(paymentRequests.id, row.id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Xoá yêu cầu thanh toán ${row.code} (${row.title}, ${row.amount} đ)`,
      before: forAudit(row),
    })
    return row
  })
  await purgeOwnerFiles(db, ctx, storage, 'payment_request', id)
  return removed
}

async function namesOf(db: DB, ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))]
  if (!wanted.length) return new Map()
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(inArray(userProfiles.id, wanted))
  return new Map(rows.map((r) => [r.id, r.name]))
}

async function facilityNames(db: DB): Promise<Map<string, string>> {
  const rows = await db.select({ id: facilities.id, name: facilities.name }).from(facilities)
  return new Map(rows.map((f) => [f.id, f.name]))
}

const facilityText = (data: RequestData, names: Map<string, string>) =>
  facilityIdsOf(data)
    .map((id) => names.get(id) ?? '')
    .filter(Boolean)
    .join(', ')

/** Phiếu đã chi bằng gì, suy từ phần đã trừ Quỹ kế toán nên đúng cả khi đổi phương thức sau khi chi. */
const paidMethodOf = (cash: number, amount: number): 'transfer' | 'mixed' | 'cash' =>
  cash <= 0 ? 'transfer' : cash < amount ? 'mixed' : 'cash'

export async function listRequests(db: DB, ctx: AccessContext) {
  const rows = await db.select().from(paymentRequests).orderBy(desc(paymentRequests.createdAt))
  const visible = rows.map(typed).filter((r) => canSeeRequest(ctx, r))
  const resendable = visible.filter((r) => canResendRequest(ctx, r)).map((r) => r.id)
  const [cashByRequest, { resendHours }, names, facilityById, events] = await Promise.all([
    getFinanceCashByRequest(
      db,
      visible.filter((r) => r.status === 'paid').map((r) => r.id),
    ),
    getApprovalSettings(db),
    namesOf(
      db,
      visible.map((r) => r.createdBy),
    ),
    facilityNames(db),
    resendable.length
      ? db.select().from(paymentRequestEvents).where(inArray(paymentRequestEvents.requestId, resendable))
      : [],
  ])
  return visible.map((r) => ({
    ...r,
    /** null khi người xem không gửi lại được; `availableAt` null là gửi được ngay. */
    resend: resendable.includes(r.id)
      ? {
          availableAt: resendAvailableAt(
            events.filter((e) => e.requestId === r.id),
            r.telegramMessages.length > 0,
            resendHours,
          ),
        }
      : null,
    data: canSeeBank(ctx, r) ? r.data : maskBank(r.data),
    facilityName: facilityText(r.data, facilityById),
    creatorName: names.get(r.createdBy) ?? '',
    allowed: {
      approve: canApprove(ctx, r),
      reject: canReturn(ctx, r),
      pay: canPay(ctx, r),
      edit: canEditRequest(ctx, r),
      remove: canDeleteRequest(ctx, r),
    },
    mine: r.createdBy === ctx.userId,
    payMethod: r.status === 'paid' ? paidMethodOf(cashByRequest.get(r.id) ?? 0, r.amount) : null,
  }))
}
export type PaymentRequestItem = Awaited<ReturnType<typeof listRequests>>[number]

export async function getRequest(db: DB, ctx: AccessContext, id: string) {
  const [found] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id))
  if (!found || !canSeeRequest(ctx, typed(found))) throw new NotFoundError('Không tìm thấy phiếu')
  const row = typed(found)
  const events = await db
    .select()
    .from(paymentRequestEvents)
    .where(eq(paymentRequestEvents.requestId, id))
    .orderBy(asc(paymentRequestEvents.createdAt))
  const [{ resendHours }, names, facilityById] = await Promise.all([
    getApprovalSettings(db),
    namesOf(db, [row.createdBy, row.approvedBy, row.paidBy, ...events.map((e) => e.actorId)]),
    facilityNames(db),
  ])
  const data = canSeeBank(ctx, row) ? row.data : maskBank(row.data)
  const sourceStates = await getSourceStates(db, ctx, row.data.lines)
  return {
    ...row,
    data: {
      ...data,
      lines: data.lines.map((l, index) => ({
        ...l,
        facilityName: facilityById.get(l.facilityId ?? '') ?? '',
        sourceState: sourceStates[index] ?? null,
      })),
    },
    facilityName: facilityText(row.data, facilityById),
    creatorName: names.get(row.createdBy) ?? '',
    events: events.map((e) => ({ ...e, actorName: names.get(e.actorId) ?? '' })),
    resendAt: resendAvailableAt(events, row.telegramMessages.length > 0, resendHours),
    allowed: {
      resend: canResendRequest(ctx, row),
      approve: canApprove(ctx, row),
      reject: canReturn(ctx, row),
      pay: canPay(ctx, row),
      adjust: canAdjustPrice(ctx, row),
      edit: canEditRequest(ctx, row),
      remove: canDeleteRequest(ctx, row),
      attach: canAttach(ctx, row),
    },
  }
}
export type PaymentRequestDetail = Awaited<ReturnType<typeof getRequest>>

registerOwnerResolver('payment_request', async (db, id) => {
  const [row] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id))
  if (!row) throw new NotFoundError()
  return {
    facilityId: row.facilityId,
    allows: (ctx, write) => (write ? canAttach(ctx, typed(row)) : canSeeRequest(ctx, typed(row))),
  }
})
