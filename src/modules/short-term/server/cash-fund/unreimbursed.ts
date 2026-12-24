import { and, desc, eq, inArray, isNull, or, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { hrEmployees, shortTermCashCategories, shortTermCashTransactions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { canView, facilityScope, type AccessContext } from '@/domain/access'

export type UnreimbursedAdvance = {
  id: string
  facilityId: string | null
  amount: number
  occurredOn: string
  note: string
  roomId: string | null
  categoryName: string | null
  recordedByName: string | null
  advancerKey: string
  advancerName: string
  advancedByEmployeeId: string | null
  advancedByUserId: string | null
  mine: boolean
}

/** Khoản nhân viên ứng chưa hoàn. Không có quyền Quỹ tiền mặt thì chỉ thấy khoản của chính mình. */
export function listUnreimbursedAdvances(db: DB, ctx: AccessContext): Promise<UnreimbursedAdvance[]> {
  const t = shortTermCashTransactions
  return selectAdvances(db, ctx, and(isNull(t.reimbursedAt), isNull(t.payrollDisbursementId)))
}

/** Khoản ứng theo id, kể cả đã hoàn: để xem lại khoản đã nằm trong phiếu. Cùng quyền xem như trên. */
export async function listAdvancesByIds(
  db: DB,
  ctx: AccessContext,
  ids: string[],
  /** Các khoản đã nằm trong phiếu chi người gọi được xem, không xét quyền Quỹ tiền mặt. */
  inRequest = false,
): Promise<UnreimbursedAdvance[]> {
  return ids.length ? selectAdvances(db, ctx, inArray(shortTermCashTransactions.id, ids), inRequest) : []
}

async function selectAdvances(
  db: DB,
  ctx: AccessContext,
  filter: SQL | undefined,
  inRequest = false,
): Promise<UnreimbursedAdvance[]> {
  const [me] = await db
    .select({ id: hrEmployees.id })
    .from(hrEmployees)
    .where(eq(hrEmployees.userProfileId, ctx.userId))
  const t = shortTermCashTransactions
  const own = or(eq(t.advancedByUserId, ctx.userId), me ? eq(t.advancedByEmployeeId, me.id) : undefined)
  const scope = facilityScope(ctx)
  const visible = inRequest
    ? undefined
    : canView(ctx, 'short_term_cash')
      ? scope === 'all'
        ? undefined
        : or(own, isNull(t.facilityId), scope.length ? inArray(t.facilityId, scope) : undefined)
      : own
  const recorder = alias(userProfiles, 'recorder')
  const rows = await db
    .select({
      t,
      userName: userProfiles.fullName,
      employeeName: hrEmployees.fullName,
      categoryName: shortTermCashCategories.name,
      recordedByName: recorder.fullName,
    })
    .from(t)
    .leftJoin(userProfiles, eq(userProfiles.id, t.advancedByUserId))
    .leftJoin(hrEmployees, eq(hrEmployees.id, t.advancedByEmployeeId))
    .leftJoin(shortTermCashCategories, eq(shortTermCashCategories.id, t.categoryId))
    .leftJoin(recorder, eq(recorder.id, t.recordedBy))
    .where(and(eq(t.kind, 'staff_advance'), filter, visible))
    .orderBy(desc(t.occurredOn))
  return rows.map(({ t: row, userName, employeeName, categoryName, recordedByName }) => ({
    id: row.id,
    facilityId: row.facilityId,
    amount: row.amount,
    occurredOn: row.occurredOn,
    note: row.note,
    roomId: row.roomId,
    categoryName,
    recordedByName,
    advancerKey: row.advancedByEmployeeId ?? row.advancedByUserId ?? row.id,
    advancerName: employeeName ?? userName ?? 'Không rõ',
    advancedByEmployeeId: row.advancedByEmployeeId,
    advancedByUserId: row.advancedByUserId,
    mine: row.advancedByUserId === ctx.userId || (!!me && row.advancedByEmployeeId === me.id),
  }))
}
