import { and, desc, eq, inArray } from 'drizzle-orm'
import { facilities, paymentRequestEvents, paymentRequests, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import type { ApprovalItem } from '@/domain/approvals'
import {
  canApprove,
  canPay,
  canSeeRequest,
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
      href: `/payments/${r.id}`,
      code: r.code,
      title: r.title,
      places: placeOf(r.data),
      detail: r.payee ? `Người nhận: ${r.payee}` : '',
      amount: r.amount,
      requesterName: nameOf(r.createdBy),
      createdAt: r.createdAt.toISOString(),
      reason: '',
      revision: r.revision,
    }
    if (r.status === 'pending')
      return {
        ...base,
        state: 'waiting',
        stateLabel: REQUEST_STATUS_LABELS.pending,
        action: canApprove(ctx, r) ? 'approve' : null,
        decidedByName: '',
        decidedAt: null,
      }
    if (r.status === 'returned') {
      const event = returns.get(r.id)
      return {
        ...base,
        state: 'rejected',
        stateLabel: 'Từ chối',
        action: null,
        decidedByName: event ? nameOf(event.actorId) : '',
        decidedAt: event ? event.createdAt.toISOString() : iso(r.createdAt),
        reason: r.returnReason,
      }
    }
    if (r.status === 'approved') {
      const pay = canPay(ctx, r)
      return {
        ...base,
        state: pay ? 'waiting' : 'done',
        stateLabel: REQUEST_STATUS_LABELS.approved,
        action: pay ? 'pay' : null,
        decidedByName: nameOf(r.approvedBy),
        decidedAt: iso(r.approvedAt),
      }
    }
    return {
      ...base,
      state: 'done',
      stateLabel: REQUEST_STATUS_LABELS.paid,
      action: null,
      decidedByName: nameOf(r.paidBy),
      decidedAt: iso(r.paidAt),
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
