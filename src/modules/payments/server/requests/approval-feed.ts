import { and, desc, eq, inArray } from 'drizzle-orm'
import { facilities, paymentRequestEvents, paymentRequests, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, type AccessContext } from '@/domain/access'
import { ownRequestReason, type ApprovalItem } from '@/domain/approvals'
import {
  canApprove,
  canDeleteRequest,
  canEditRequest,
  canSeeRequest,
  INTERNAL_TAG,
  facilityIdsOf,
  REQUEST_STATUS_LABELS,
  type RequestData,
  type RequestRule,
} from '../../domain/payment-request'

const LIMIT = 500
const iso = (date: Date | null) => (date ? date.toISOString() : null)

/** Đề nghị chi mà người xem thấy, dựng thành mục cho trang Duyệt. */
export async function listApprovalFeed(db: DB, ctx: AccessContext): Promise<ApprovalItem[]> {
  const found = await db.select().from(paymentRequests).orderBy(desc(paymentRequests.createdAt)).limit(LIMIT)
  const rows = found.map((r) => ({ ...r, status: r.status as RequestRule['status'], data: r.data as RequestData }))
  const visible = rows.filter((r) => canSeeRequest(ctx, r))
  const returnedIds = visible.filter((r) => r.status === 'returned').map((r) => r.id)
  const [people, places, returns] = await Promise.all([
    db.select({ id: userProfiles.id, name: userProfiles.fullName }).from(userProfiles),
    db.select({ id: facilities.id, name: facilities.name }).from(facilities),
    returnedEvents(db, returnedIds),
  ])
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? ''
  const placeOf = (data: RequestData) =>
    facilityIdsOf(data)
      .map((id) => places.find((f) => f.id === id)?.name ?? '')
      .filter(Boolean)
      .join(', ')

  return visible.map((r): ApprovalItem => {
    const base = {
      key: `payment:${r.id}`,
      kind: 'payment' as const,
      id: r.id,
      href: `/approvals/payments/${r.id}`,
      code: r.code,
      tag: r.data.internal ? INTERNAL_TAG : undefined,
      title: r.title,
      places: placeOf(r.data),
      detail: r.payee,
      amount: r.amount,
      requesterName: nameOf(r.createdBy),
      createdAt: r.createdAt.toISOString(),
      reason: '',
      revision: r.revision,
      mine: r.createdBy === ctx.userId,
      canWithdraw: r.status === 'pending' && r.createdBy === ctx.userId && canDeleteRequest(ctx, r),
    }
    if (r.status === 'pending')
      return {
        ...base,
        state: 'waiting',
        stateLabel: REQUEST_STATUS_LABELS.pending,
        action: canApprove(ctx, r) ? 'approve' : null,
        blockedReason: ownRequestReason(ctx, r.createdBy, can(ctx, 'payments_approve')),
        decidedByName: '',
        decidedAt: null,
      }
    if (r.status === 'returned') {
      const event = returns.get(r.id)
      return {
        ...base,
        state: 'rejected',
        stateLabel: REQUEST_STATUS_LABELS.returned,
        // Người gửi sửa phiếu của mình; quản trị viên sửa thay được.
        action: (base.mine || ctx.isAdmin) && canEditRequest(ctx, r) ? 'resubmit' : null,
        decidedByName: event ? nameOf(event.actorId) : '',
        decidedAt: event ? event.createdAt.toISOString() : iso(r.createdAt),
        reason: r.returnReason,
      }
    }
    // Trang Duyệt chỉ lo duyệt: đã duyệt là xong, chi hay chưa thì xem ở Đề nghị chi.
    return {
      ...base,
      state: 'done',
      stateLabel: 'Đã duyệt',
      action: null,
      decidedByName: nameOf(r.approvedBy),
      decidedAt: iso(r.approvedAt ?? r.paidAt ?? r.createdAt),
    }
  })
}

/** Lần từ chối gần nhất của từng phiếu: ai từ chối và lúc nào. */
async function returnedEvents(db: DB, ids: string[]) {
  const latest = new Map<string, { actorId: string; createdAt: Date }>()
  if (!ids.length) return latest
  const events = await db
    .select({
      requestId: paymentRequestEvents.requestId,
      actorId: paymentRequestEvents.actorId,
      createdAt: paymentRequestEvents.createdAt,
    })
    .from(paymentRequestEvents)
    .where(and(inArray(paymentRequestEvents.requestId, ids), eq(paymentRequestEvents.action, 'returned')))
    .orderBy(paymentRequestEvents.createdAt)
  for (const e of events) latest.set(e.requestId, { actorId: e.actorId, createdAt: e.createdAt })
  return latest
}
