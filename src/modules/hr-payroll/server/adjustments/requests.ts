import { and, asc, eq } from 'drizzle-orm'
import { hrSalaryAdvances, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { lockPayroll } from '@/modules/hr-core'
import { getMyEmployeeId } from '@/modules/hr'
import { loadAccessContext, readAppSetting, recordAudit, writeAppSetting } from '@/modules/platform'
import {
  ADVANCE_APPROVERS_KEY,
  advanceApproversSchema,
  canDecideAdvance,
  type AdvanceApproverIds,
} from '../../domain/advance-approvers'
import { advanceRejectSchema, advanceRequestSchema } from './schemas'
import { assertAdvanceAllocationUnrecorded } from './service'

export type AdvanceRow = typeof hrSalaryAdvances.$inferSelect

const OPEN_MESSAGE = 'Bạn đang có một yêu cầu ứng lương chờ duyệt. Hãy rút hoặc chờ xử lý xong'
const DONE_MESSAGE = 'Yêu cầu đã được xử lý'

async function lockAdvance(tx: Pick<DB, 'select'>, id: string): Promise<AdvanceRow> {
  const [row] = await tx.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id)).for('update')
  if (!row) throw new NotFoundError()
  return row
}

/** Nhân viên gửi yêu cầu ứng lương của chính mình; mỗi người chỉ một yêu cầu chờ duyệt. */
export async function requestSalaryAdvance(
  db: DB,
  ctx: AccessContext,
  input: unknown,
  now: Date = new Date(),
): Promise<AdvanceRow> {
  const data = parseInput(advanceRequestSchema, input)
  const employeeId = await getMyEmployeeId(db, ctx)
  if (!employeeId) throw new ValidationError('Tài khoản chưa có hồ sơ nhân viên nên chưa gửi được yêu cầu ứng')
  if (data.paidOn < todayVN(now))
    throw new ValidationError('Ngày cần không được trước hôm nay', { paidOn: 'Ngày cần không được trước hôm nay' })
  return db.transaction(async (tx) => {
    const [open] = await tx
      .select({ id: hrSalaryAdvances.id })
      .from(hrSalaryAdvances)
      .where(and(eq(hrSalaryAdvances.employeeId, employeeId), eq(hrSalaryAdvances.status, 'requested')))
    if (open) throw new ValidationError(OPEN_MESSAGE)
    // Chỉ mục duy nhất ở DB là lưới an toàn khi hai lần gửi đến cùng lúc (toActionResult đổi lỗi này thành cùng thông báo).
    const [row] = await tx
      .insert(hrSalaryAdvances)
      .values({
        employeeId,
        paidOn: data.paidOn,
        startMonth: data.paidOn.slice(0, 7),
        amount: data.amount,
        method: data.method,
        reason: data.reason,
        status: 'requested',
        createdBy: ctx.userId,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'hr_advance',
      entityId: row.id,
      summary: 'Gửi yêu cầu ứng lương',
      after: row,
    })
    return row
  })
}

/** Người gửi rút yêu cầu khi còn chờ duyệt. */
export async function cancelSalaryAdvanceRequest(db: DB, ctx: AccessContext, id: string): Promise<AdvanceRow> {
  return db.transaction(async (tx) => {
    const before = await lockAdvance(tx, id)
    if (before.createdBy !== ctx.userId) throw new ForbiddenError('Chỉ người gửi rút được yêu cầu')
    if (before.status !== 'requested') throw new ValidationError('Yêu cầu đã được xử lý, không rút được')
    const [row] = await tx
      .update(hrSalaryAdvances)
      .set({ status: 'cancelled' })
      .where(eq(hrSalaryAdvances.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_advance',
      entityId: id,
      summary: 'Rút yêu cầu ứng lương',
      before,
      after: row,
    })
    return row
  })
}

/** Duyệt: yêu cầu thành khoản ứng chờ chi, tính vào lương từ kỳ của ngày cần. */
export async function approveSalaryAdvance(db: DB, ctx: AccessContext, id: string): Promise<AdvanceRow> {
  return db.transaction(async (tx) => {
    const before = await lockAdvance(tx, id)
    if (!canDecideAdvance(ctx, before, await loadAdvanceApproverIds(tx)))
      throw new ForbiddenError('Bạn không được duyệt yêu cầu này')
    if (before.status !== 'requested') throw new ValidationError(DONE_MESSAGE)
    // Khoản ứng vào kỳ đã ghi thực chi sẽ làm lệch phân bổ đã lưu, nên chặn như khi nhân sự ghi trực tiếp.
    await lockPayroll(tx, before.startMonth)
    await assertAdvanceAllocationUnrecorded(tx, before.employeeId, before.startMonth)
    const [row] = await tx
      .update(hrSalaryAdvances)
      .set({ status: 'pending', decidedBy: ctx.userId, decidedAt: new Date() })
      .where(eq(hrSalaryAdvances.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_advance',
      entityId: id,
      summary: 'Duyệt yêu cầu ứng lương',
      before,
      after: row,
    })
    return row
  })
}

/** Từ chối cần lý do để nhân viên biết. */
export async function rejectSalaryAdvance(db: DB, ctx: AccessContext, input: unknown): Promise<AdvanceRow> {
  const { id, reason } = parseInput(advanceRejectSchema, input)
  return db.transaction(async (tx) => {
    const before = await lockAdvance(tx, id)
    if (!canDecideAdvance(ctx, before, await loadAdvanceApproverIds(tx)))
      throw new ForbiddenError('Bạn không được từ chối yêu cầu này')
    if (before.status !== 'requested') throw new ValidationError(DONE_MESSAGE)
    const [row] = await tx
      .update(hrSalaryAdvances)
      .set({ status: 'rejected', rejectReason: reason, decidedBy: ctx.userId, decidedAt: new Date() })
      .where(eq(hrSalaryAdvances.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_advance',
      entityId: id,
      summary: 'Từ chối yêu cầu ứng lương',
      before,
      after: row,
    })
    return row
  })
}

/** Người được chọn duyệt; `null` khi chưa chọn ai (mọi người có quyền Duyệt chi đều duyệt được). */
export async function loadAdvanceApproverIds(db: Pick<DB, 'select'>): Promise<AdvanceApproverIds> {
  const parsed = advanceApproversSchema.safeParse(await readAppSetting(db, ADVANCE_APPROVERS_KEY))
  return parsed.success && parsed.data.userIds.length > 0 ? new Set(parsed.data.userIds) : null
}

export type AdvanceApproverRow = {
  id: string
  name: string
  telegramId: string | null
  isAdmin: boolean
  /** Được chọn làm người duyệt. */
  selected: boolean
  /** Đang duyệt được thật: người được chọn, hoặc mọi người có quyền khi chưa chọn ai. */
  active: boolean
}

/** Những người có thể duyệt ứng lương (quản trị viên và người có quyền Duyệt chi), kèm việc họ được chọn hay không. */
export async function listAdvanceApprovers(db: DB): Promise<AdvanceApproverRow[]> {
  const chosen = await loadAdvanceApproverIds(db)
  const users = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName, telegramId: userProfiles.telegramUserId })
    .from(userProfiles)
    .where(eq(userProfiles.isActive, true))
    .orderBy(asc(userProfiles.fullName))
  const found: AdvanceApproverRow[] = []
  for (const user of users) {
    const ctx = await loadAccessContext(db, user.id)
    if (!ctx || !can(ctx, 'payments_approve')) continue
    const selected = chosen?.has(user.id) ?? false
    found.push({ ...user, isAdmin: ctx.isAdmin, selected, active: chosen === null || selected })
  }
  return found
}

/** Chọn người duyệt (quản trị, cài đặt chung). Chỉ chọn được người đang hoạt động có quyền Duyệt chi; rỗng là bỏ chọn hết. */
export async function saveAdvanceApprovers(db: DB, ctx: AccessContext, input: unknown): Promise<string[]> {
  const { userIds } = parseInput(advanceApproversSchema, input)
  const ids = [...new Set(userIds)]
  for (const id of ids) {
    const chosen = await loadAccessContext(db, id)
    if (!chosen || !can(chosen, 'payments_approve'))
      throw new ValidationError('Chỉ chọn được người có quyền Duyệt chi và đang hoạt động')
  }
  await writeAppSetting(db, ctx, ADVANCE_APPROVERS_KEY, { userIds: ids }, 'Chọn người duyệt ứng lương')
  return ids
}
