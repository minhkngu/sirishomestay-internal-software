import { eq, sql, inArray } from 'drizzle-orm'
import { financeCashEntries } from '@/db'
import type { DB } from '@/db/client'
import { z } from 'zod'
import { assertCan, assertCanView, type AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { formatVND } from '@/domain/money'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import {
  FINANCE_CASH_ORPHAN_NOTE,
  financeCashBalance,
  financeCashEntryInput,
  signedFinanceCash,
  type FinanceCashKind,
} from '../../domain/finance-cash'

/** Ai được chi phiếu (quyền Chi tiền) thì xem và quản lý sổ tiền mặt của tài chính. */
const PERMISSION = 'payments_pay'

export type FinanceCashRow = {
  id: string
  kind: FinanceCashKind
  amount: number
  occurredOn: string
  note: string
  requestId: string | null
  requestCode: string | null
  advanceId: string | null
  /** Số dư ngay sau dòng này. */
  balanceAfter: number
}

/** Khoá chung để hai thao tác cùng lúc không cùng thấy một số dư rồi chi vượt. */
async function lockBook(tx: Pick<DB, 'execute'>) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('finance_cash_entries'))`)
}

async function currentBalance(tx: Pick<DB, 'select'>): Promise<number> {
  const [row] = await tx
    .select({
      balance: sql<string>`coalesce(sum(case when ${financeCashEntries.kind} = 'topup' then ${financeCashEntries.amount} else -${financeCashEntries.amount} end), 0)`,
    })
    .from(financeCashEntries)
  return Number(row.balance)
}

function assertEnough(balance: number, amount: number) {
  if (amount > balance)
    throw new ValidationError(
      `Sổ tiền mặt không đủ: còn ${formatVND(balance)} ₫, cần ${formatVND(amount)} ₫. Hãy nạp thêm tiền vào sổ.`,
    )
}

/** Chỉ số dư hiện có, cho nơi chi phiếu cần cho người chi biết còn bao nhiêu. */
export async function getFinanceCashBalance(db: DB, ctx: AccessContext): Promise<number> {
  assertCanView(ctx, PERMISSION)
  return currentBalance(db)
}

/** Số dư và các dòng, mới nhất trước; mỗi dòng kèm số dư ngay sau nó. */
export async function getFinanceCash(db: DB, ctx: AccessContext) {
  assertCanView(ctx, PERMISSION)
  const rows = await db
    .select()
    .from(financeCashEntries)
    .orderBy(financeCashEntries.occurredOn, financeCashEntries.createdAt, financeCashEntries.id)
  let running = 0
  const withBalance: FinanceCashRow[] = rows.map((r) => {
    running += signedFinanceCash(r.kind, r.amount)
    return {
      id: r.id,
      kind: r.kind,
      amount: r.amount,
      occurredOn: r.occurredOn,
      note: r.note,
      requestId: r.requestId,
      requestCode: r.requestCode,
      advanceId: r.advanceId,
      balanceAfter: running,
    }
  })
  return {
    balance: financeCashBalance(rows),
    totalIn: rows.filter((r) => r.kind === 'topup').reduce((s, r) => s + r.amount, 0),
    totalOut: rows.filter((r) => r.kind !== 'topup').reduce((s, r) => s + r.amount, 0),
    rows: withBalance.reverse(),
  }
}

/** Nạp hoặc rút tiền nhập tay. Rút không được vượt số dư. */
export async function addFinanceCashEntry(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, PERMISSION)
  const data = parseInput(financeCashEntryInput, input)
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    await lockBook(tx)
    if (data.kind === 'withdraw') assertEnough(await currentBalance(tx), data.amount)
    const [row] = await tx
      .insert(financeCashEntries)
      .values({ ...data, createdBy: ctx.userId })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'finance_cash_entry',
      entityId: row.id,
      summary: `${data.kind === 'topup' ? 'Nạp' : 'Rút'} ${formatVND(data.amount)} ₫ ${data.kind === 'topup' ? 'vào' : 'khỏi'} sổ tiền mặt tài chính`,
      after: row,
    })
    return row
  })
}

/** Xoá dòng nhập tay nhầm; dòng chi phiếu không xoá được, và số dư không được âm sau khi xoá. */
export async function deleteFinanceCashEntry(db: DB, ctx: AccessContext, id: string) {
  assertCan(ctx, PERMISSION)
  if (!z.uuid().safeParse(id).success) throw new ValidationError('Mã dòng sổ tiền mặt không hợp lệ')
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    await lockBook(tx)
    const [row] = await tx.select().from(financeCashEntries).where(eq(financeCashEntries.id, id))
    if (!row) throw new NotFoundError()
    if (!ctx.isAdmin && row.createdBy !== ctx.userId)
      throw new ForbiddenError('Chỉ quản trị viên hoặc người tạo mới xoá được dòng này')
    if (row.kind === 'payment') throw new ValidationError('Dòng chi phiếu thanh toán không xoá được')
    if (row.kind === 'advance')
      throw new ValidationError('Dòng chi ứng lương: chuyển khoản ứng về chờ chi ở trang Ứng lương')
    if (row.kind === 'topup' && (await currentBalance(tx)) - row.amount < 0)
      throw new ValidationError('Xoá dòng nạp này làm số dư âm vì tiền đã được chi')
    await tx.delete(financeCashEntries).where(eq(financeCashEntries.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'finance_cash_entry',
      entityId: id,
      summary: `Xoá dòng ${row.kind === 'topup' ? 'nạp' : 'rút'} ${formatVND(row.amount)} ₫ khỏi sổ tiền mặt tài chính`,
      before: row,
    })
    return row
  })
}

/**
 * Trừ sổ khi chi một khoản phiếu thanh toán bằng tiền mặt. Chạy trong transaction của việc chi phiếu
 * (nơi gọi đã kiểm quyền Chi tiền); không đủ số dư thì từ chối cả đợt.
 */
export async function spendFinanceCash(
  tx: DB,
  ctx: AccessContext,
  input: { amount: number; occurredOn: string; requestId: string; requestCode: string; note: string },
) {
  await lockBook(tx)
  assertEnough(await currentBalance(tx), input.amount)
  const [row] = await tx
    .insert(financeCashEntries)
    .values({
      kind: 'payment',
      amount: input.amount,
      occurredOn: input.occurredOn,
      note: input.note,
      requestId: input.requestId,
      requestCode: input.requestCode,
      createdBy: ctx.userId,
    })
    .returning()
  return row
}

/**
 * Trừ sổ khi chi ứng lương bằng tiền của sổ này. Chạy trong transaction của việc chi (nơi gọi đã kiểm quyền);
 * không đủ số dư thì từ chối. Mỗi khoản ứng chỉ có một dòng.
 */
export async function spendFinanceCashForAdvance(
  tx: DB,
  ctx: AccessContext,
  input: { advanceId: string; amount: number; occurredOn: string; note: string },
) {
  await lockBook(tx)
  assertEnough(await currentBalance(tx), input.amount)
  const [row] = await tx
    .insert(financeCashEntries)
    .values({ ...input, kind: 'advance', createdBy: ctx.userId })
    .returning()
  return row
}

/** Số tiền của sổ này đã chi cho một khoản ứng (0 nếu không chi từ sổ). */
export async function getFinanceCashOfAdvance(tx: Pick<DB, 'select'>, advanceId: string): Promise<number> {
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${financeCashEntries.amount}), 0)` })
    .from(financeCashEntries)
    .where(eq(financeCashEntries.advanceId, advanceId))
  return Number(row.total)
}

/** Hoàn tiền về sổ khi khoản ứng trở lại chờ chi hoặc bị xoá, trong transaction của việc đó. */
export async function releaseFinanceCashOfAdvance(tx: DB, ctx: AccessContext, advanceId: string) {
  await lockBook(tx)
  const rows = await tx.delete(financeCashEntries).where(eq(financeCashEntries.advanceId, advanceId)).returning()
  if (!rows.length) return
  await recordAudit(tx, ctx, {
    action: 'delete',
    entity: 'finance_cash_entry',
    entityId: rows[0]!.id,
    summary: `Hoàn ${formatVND(rows.reduce((sum, r) => sum + r.amount, 0))} ₫ chi ứng lương về sổ tiền mặt tài chính`,
    before: rows,
  })
}

/** Tổng tiền mặt một phiếu đã trừ khỏi sổ (0 nếu phiếu không chi tiền mặt). */
export async function getFinanceCashOfRequest(db: DB, ctx: AccessContext, requestId: string): Promise<number> {
  assertCanView(ctx, PERMISSION)
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${financeCashEntries.amount}), 0)` })
    .from(financeCashEntries)
    .where(eq(financeCashEntries.requestId, requestId))
  return Number(row.total)
}

/**
 * Phần tiền mặt đã trừ sổ của từng phiếu, cho danh sách phiếu (phiếu không chi tiền mặt không có trong kết quả).
 * Không kiểm quyền: nơi gọi chỉ đưa vào các phiếu người xem được thấy.
 */
export async function getFinanceCashByRequest(db: DB, requestIds: string[]): Promise<Map<string, number>> {
  if (!requestIds.length) return new Map()
  const rows = await db
    .select({ requestId: financeCashEntries.requestId, total: sql<string>`sum(${financeCashEntries.amount})` })
    .from(financeCashEntries)
    .where(inArray(financeCashEntries.requestId, requestIds))
    .groupBy(financeCashEntries.requestId)
  return new Map(rows.map((r) => [r.requestId!, Number(r.total)]))
}

/**
 * Gỡ các dòng chi của một phiếu bị xoá, trong transaction xoá phiếu.
 * `refund`: tiền đã hoàn về nên xoá dòng, số dư tăng lại; `keep`: tiền không hoàn về nên giữ dòng, đánh dấu phiếu đã xoá.
 */
export async function releaseFinanceCashOfRequest(
  tx: DB,
  ctx: AccessContext,
  input: { requestId: string; requestCode: string; mode: 'refund' | 'keep' },
) {
  await lockBook(tx)
  const rows = await tx.select().from(financeCashEntries).where(eq(financeCashEntries.requestId, input.requestId))
  if (!rows.length) return
  const total = rows.reduce((sum, r) => sum + r.amount, 0)
  if (input.mode === 'refund') {
    await tx.delete(financeCashEntries).where(eq(financeCashEntries.requestId, input.requestId))
  } else {
    await tx
      .update(financeCashEntries)
      .set({ note: sql`${FINANCE_CASH_ORPHAN_NOTE} || ' · ' || ${financeCashEntries.note}` })
      .where(eq(financeCashEntries.requestId, input.requestId))
  }
  await recordAudit(tx, ctx, {
    action: input.mode === 'refund' ? 'delete' : 'update',
    entity: 'finance_cash_entry',
    summary:
      input.mode === 'refund'
        ? `Xoá phiếu ${input.requestCode}: hoàn ${formatVND(total)} ₫ về sổ tiền mặt tài chính`
        : `Xoá phiếu ${input.requestCode}: giữ khoản chi ${formatVND(total)} ₫ trong sổ tiền mặt (tiền không hoàn về)`,
    before: rows,
  })
}
