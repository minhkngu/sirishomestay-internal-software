import { and, eq, inArray, or } from 'drizzle-orm'
import { hrEmployees, shortTermCashCategories, shortTermCashTransactions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  NotFoundError,
  type AccessContext,
  canView,
  assertCanOnRecord,
  assertCanDeleteOnRecord,
} from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import { z } from 'zod'
import { resolveAdvancer } from './service'

export type AssetPurchaseCashRow = typeof shortTermCashTransactions.$inferSelect

const PURCHASE_CATEGORY = 'Mua sắm'
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
const spendSchema = z
  .object({
    purchaseId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    facilityId: z.string().uuid().nullable().optional(),
    purchaseKind: z.enum(['deposit', 'payment']),
    amount: z.number().int().positive('Số tiền phải lớn hơn 0'),
    occurredOn: isoDate,
    note: z.string().trim().default(''),
    assetLabel: z.string().trim().default(''),
    /** Có một trong hai: nhân viên trả trước, ghi thành khoản ứng chờ hoàn thay vì trừ quỹ. */
    advancedByUserId: z.string().uuid().nullable().optional(),
    advancedByEmployeeId: z.string().uuid().nullable().optional(),
  })
  .refine((d) => !!(d.purchaseId || d.assetId), { message: 'Thiếu mã lô mua hàng' })
const patchSchema = z.object({
  purchaseKind: z.enum(['deposit', 'payment']),
  amount: z.number().int().positive('Số tiền phải lớn hơn 0'),
  occurredOn: isoDate,
  note: z.string().trim().default(''),
})

const noteOf = (label: string, note: string) =>
  [label ? `Mua hàng: ${label}` : 'Mua hàng', note].filter(Boolean).join(' · ')

/**
 * Ghi một khoản chi mua hàng (cọc hoặc thanh toán) vào Quỹ tiền mặt: trừ thẳng quỹ, hoặc là khoản nhân viên ứng.
 * Chỉ cần quyền Mua hàng tại cơ sở, không cần quyền Quỹ tiền mặt.
 * Nơi gọi (module purchasing) đã kiểm tài sản tồn tại và thuộc cơ sở này.
 */
export async function recordAssetPurchaseCash(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<AssetPurchaseCashRow> {
  const data = parseInput(spendSchema, input)
  assertCanOnRecord(ctx, 'purchasing', data.facilityId ?? null, 'all_facilities')
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: shortTermCashCategories.id })
      .from(shortTermCashCategories)
      .where(and(eq(shortTermCashCategories.direction, 'out'), eq(shortTermCashCategories.linkType, 'purchase')))
    const categoryId =
      found?.id ??
      (
        await tx
          .insert(shortTermCashCategories)
          .values({ direction: 'out', name: PURCHASE_CATEGORY, linkType: 'purchase', sortOrder: 21, isActive: true })
          .returning()
      )[0].id
    const advancer =
      data.advancedByUserId || data.advancedByEmployeeId
        ? await resolveAdvancer(
            tx,
            { userId: data.advancedByUserId, employeeId: data.advancedByEmployeeId },
            ctx.userId,
            'advancedByUserId',
            'Nhân viên ứng tiền không hợp lệ',
          )
        : null
    const [row] = await tx
      .insert(shortTermCashTransactions)
      .values({
        kind: advancer ? 'staff_advance' : 'cash_out',
        advancedByUserId: advancer?.userId ?? null,
        advancedByEmployeeId: advancer?.employeeId ?? null,
        amount: data.amount,
        occurredOn: data.occurredOn,
        facilityId: data.facilityId ?? null,
        categoryId,
        note: noteOf(data.assetLabel, data.note),
        purchaseId: data.purchaseId ?? null,
        assetId: data.assetId ?? null,
        purchaseKind: data.purchaseKind,
        recordedBy: ctx.userId,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_cash_transaction',
      entityId: row.id,
      facilityId: data.facilityId ?? undefined,
      summary: `${advancer ? 'Nhân viên ứng mua hàng' : 'Chi mua hàng'} ${data.purchaseKind === 'deposit' ? '(đặt cọc)' : '(thanh toán)'}: ${data.assetLabel}`,
      after: row,
    })
    return row
  })
}

async function loadPurchaseTx(tx: Pick<DB, 'select'>, ctx: AccessContext, id: string): Promise<AssetPurchaseCashRow> {
  const [row] = await tx.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
  if (!row || (!row.purchaseId && !row.assetId) || !row.facilityId) throw new NotFoundError()
  assertCan(ctx, 'purchasing', row.facilityId)
  if (row.payrollDisbursementId) throw new ValidationError('Khoản ứng đã trả vào lương, không sửa hoặc xoá được')
  if (row.reimbursedAt)
    throw new ValidationError('Khoản ứng đã hoàn cho nhân viên. Huỷ hoàn ở Quỹ tiền mặt trước khi sửa hoặc xoá')
  return row
}

export async function updateAssetPurchaseCash(
  db: DB,
  ctx: AccessContext,
  txId: string,
  input: unknown,
  assetLabel = '',
): Promise<AssetPurchaseCashRow> {
  const data = parseInput(patchSchema, input)
  return db.transaction(async (tx) => {
    const before = await loadPurchaseTx(tx, ctx, txId)
    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        amount: data.amount,
        occurredOn: data.occurredOn,
        purchaseKind: data.purchaseKind,
        note: noteOf(assetLabel, data.note),
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, txId))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      entityId: txId,
      facilityId: before.facilityId ?? undefined,
      summary: 'Sửa khoản chi mua hàng',
      before,
      after,
    })
    return after
  })
}

export async function deleteAssetPurchaseCash(db: DB, ctx: AccessContext, txId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await loadPurchaseTx(tx, ctx, txId)
    assertCanDeleteOnRecord(ctx, 'purchasing', before.facilityId ?? null, 'all_facilities')
    await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, txId))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'short_term_cash_transaction',
      entityId: txId,
      facilityId: before.facilityId ?? undefined,
      summary: 'Xoá khoản chi mua hàng',
      before,
    })
  })
}

/** Các khoản chi mua hàng của những tài sản đã cho, chỉ ở cơ sở người dùng có quyền Mua hàng. */
export async function listAssetPurchaseCash(
  db: DB,
  ctx: AccessContext,
  ids: string[],
): Promise<AssetPurchaseCashRow[]> {
  if (!ids.length) return []
  const rows = await db
    .select()
    .from(shortTermCashTransactions)
    .where(or(inArray(shortTermCashTransactions.purchaseId, ids), inArray(shortTermCashTransactions.assetId, ids)))
    .orderBy(shortTermCashTransactions.occurredOn, shortTermCashTransactions.createdAt)
  return rows.filter(
    (r) => r.facilityId && (ctx.isAdmin || ctx.facilityIds.has(r.facilityId)) && canView(ctx, 'purchasing'),
  )
}

export type PurchaseAdvance = { cashTransactionId: string; name: string; reimbursed: boolean }

/** Khoản nhân viên ứng của một lô mua hàng: ai ứng, đã hoàn chưa. */
export async function listPurchaseAdvances(db: DB, ctx: AccessContext, purchaseId: string): Promise<PurchaseAdvance[]> {
  const rows = (await listAssetPurchaseCash(db, ctx, [purchaseId])).filter((r) => r.kind === 'staff_advance')
  if (!rows.length) return []
  const names = await db
    .select({
      id: shortTermCashTransactions.id,
      userName: userProfiles.fullName,
      employeeName: hrEmployees.fullName,
    })
    .from(shortTermCashTransactions)
    .leftJoin(userProfiles, eq(userProfiles.id, shortTermCashTransactions.advancedByUserId))
    .leftJoin(hrEmployees, eq(hrEmployees.id, shortTermCashTransactions.advancedByEmployeeId))
    .where(
      inArray(
        shortTermCashTransactions.id,
        rows.map((r) => r.id),
      ),
    )
  const byId = new Map(names.map((n) => [n.id, n.userName ?? n.employeeName ?? 'Nhân viên']))
  return rows.map((r) => ({
    cashTransactionId: r.id,
    name: byId.get(r.id) ?? 'Nhân viên',
    reimbursed: !!(r.reimbursedAt || r.payrollDisbursementId),
  }))
}
