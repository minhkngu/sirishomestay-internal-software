import { and, asc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { invoiceLines, invoices, leases, payments, tenantWalletEntries } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanDelete, canDelete, type AccessContext } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { recordAudit, recordAuditBatch } from '@/modules/platform'
import { clampWalletUse, splitReceipt } from '../../domain/wallet'
import { addWalletEntry, settleRemovedPayments, walletBalance, type PaymentRemoval } from '../wallet/service'
import { readInvoiceAmounts } from './amounts'
import { syncDepositWithInvoice } from './deposit-sync'
import { facilityOfLease, getInvoice } from './queries'
import { parse } from './schemas'

const paymentSchema = z.object({
  paidOn: z.iso.date(),
  amount: z
    .number()
    .int()
    .safe()
    .refine((n) => n !== 0),
  method: z.enum(['cash', 'transfer', 'other']),
  note: z.string().optional(),
})
export async function addPayment(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: { paidOn: string; amount: number; method: 'cash' | 'transfer' | 'other'; note?: string },
) {
  const data = parse(paymentSchema, input)
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as DB
    await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.id, id)).for('update')
    const inv = await getInvoice(tx, ctx, id)
    if (inv.status !== 'approved') throw new ValidationError('Chỉ ghi thu cho hoá đơn đã duyệt')
    const lines = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id))
    const total = lines.reduce((n, l) => n + l.amount, 0)
    if ((total >= 0 && data.amount < 0) || (total < 0 && data.amount > 0))
      throw new ValidationError('Số tiền không phù hợp với hoá đơn')
    const paidRows = await tx.select({ amount: payments.amount }).from(payments).where(eq(payments.invoiceId, id))
    const paidSum = paidRows.reduce((n, p) => n + p.amount, 0)
    const owed = total - paidSum
    if (Math.abs(data.amount) > Math.abs(owed))
      throw new ValidationError(
        'Số tiền thu vượt quá dư nợ hoá đơn; hãy dùng thu tiền theo hợp đồng để đưa phần dư vào ví',
      )
    const [row] = await tx
      .insert(payments)
      .values({ ...data, invoiceId: id, receivedBy: ctx.userId })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'payment',
      entityId: row.id,
      facilityId: inv.facilityId,
      summary: 'Ghi nhận thanh toán',
      after: row,
    })
    await syncDepositWithInvoice(tx, ctx, id)
    return row
  })
}
const leasePaymentSchema = z
  .object({
    paidOn: z.iso.date(),
    /** Tiền khách đưa. Phần vượt tổng dư nợ không bị chặn: tự vào ví khách. */
    amount: z.number().int().safe().nonnegative('Số tiền không được âm'),
    /** Số dùng từ ví khách để gạch nợ; không vượt số dư ví và dư nợ. */
    walletAmount: z.number().int().safe().nonnegative('Số tiền dùng ví không được âm').optional(),
    method: z.enum(['cash', 'transfer', 'other']),
    note: z.string().max(500).optional(),
  })
  .refine((v) => v.amount + (v.walletAmount ?? 0) > 0, { message: 'Số tiền phải lớn hơn 0', path: ['amount'] })
/** Hoá đơn đã duyệt của hợp đồng còn thiếu tiền (tổng dương), cũ nhất trước, kèm số còn thiếu. */
async function openInvoices(tx: Pick<DB, 'select'>, leaseId: string) {
  const rows = await tx
    .select({ id: invoices.id, facilityId: invoices.facilityId })
    .from(invoices)
    .where(and(eq(invoices.leaseId, leaseId), eq(invoices.status, 'approved')))
    .orderBy(asc(invoices.periodStart), asc(invoices.createdAt))
  if (!rows.length) return []
  const ids = rows.map((r) => r.id)
  const amounts = await readInvoiceAmounts(tx, ids)
  return rows
    .map((r) => ({ ...r, ...amounts.get(r.id)! }))
    .filter((r) => r.total > 0)
    .map((r) => ({ ...r, owed: r.total - r.paid }))
    .filter((r) => r.owed > 0)
}
/** Tổng dư nợ của hợp đồng: tổng còn thiếu của các hoá đơn đã duyệt. */
export async function leaseDebt(db: DB, ctx: AccessContext, leaseId: string): Promise<number> {
  await facilityOfLease(db, ctx, leaseId)
  return (await openInvoices(db, leaseId)).reduce((n, r) => n + r.owed, 0)
}
/** Số dư ví của khách (người thuê chính), để popup thu tiền hiện lựa chọn dùng ví. */
export async function leaseWalletBalance(db: DB, ctx: AccessContext, leaseId: string): Promise<number> {
  await facilityOfLease(db, ctx, leaseId)
  const [l] = await db.select({ tenantId: leases.tenantId }).from(leases).where(eq(leases.id, leaseId))
  return l ? walletBalance(db, l.tenantId) : 0
}
/**
 * Ghi một khoản thu cho hợp đồng, tự gạch các hoá đơn đã duyệt từ cũ đến mới. Phần ví dùng gạch trước (method `wallet`),
 * rồi tiền khách đưa; tiền vượt tổng dư nợ không bị chặn mà vào ví khách (loại `overpay`).
 */
export async function recordLeasePayment(
  db: DB,
  ctx: AccessContext,
  leaseId: string,
  input: {
    paidOn: string
    amount: number
    walletAmount?: number
    method: 'cash' | 'transfer' | 'other'
    note?: string
  },
) {
  const data = parse(leasePaymentSchema, input)
  const facilityId = await facilityOfLease(db, ctx, leaseId)
  return db.transaction(async (tx0) => {
    const tx = tx0 as unknown as DB
    await tx.execute(sql`select id from leases where id = ${leaseId} for update`)
    const [lease] = await tx.select({ tenantId: leases.tenantId }).from(leases).where(eq(leases.id, leaseId))
    if (!lease) throw new NotFoundError()
    // Khoá người thuê để hai lần thu cùng lúc không dùng quá số dư ví
    await tx.execute(sql`select id from tenants where id = ${lease.tenantId} for update`)
    const open = await openInvoices(tx, leaseId)
    const debt = open.reduce((n, r) => n + r.owed, 0)
    if (!open.length) throw new ValidationError('Hợp đồng không có hoá đơn cần thu')
    const walletWanted = data.walletAmount ?? 0
    const balance = await walletBalance(tx, lease.tenantId)
    if (walletWanted > balance) throw new ValidationError(`Số dư ví không đủ (còn ${balance.toLocaleString('vi-VN')})`)
    if (walletWanted > debt)
      throw new ValidationError(`Số tiền dùng ví vượt tổng dư nợ ${debt.toLocaleString('vi-VN')}`)
    const walletUse = clampWalletUse(walletWanted, balance, debt)
    // Ví đã đủ trả hết nợ mà còn đưa tiền mặt: phần dư sẽ không có phiếu thu nào để gắn, nên từ chối
    if (walletUse >= debt && data.amount > 0)
      throw new ValidationError('Ví đã đủ trả nợ: bỏ phần tiền mặt hoặc giảm số dùng ví')
    const { toWallet } = splitReceipt(data.amount, debt - walletUse)
    const created: (typeof payments.$inferSelect)[] = []
    const walletEntries: { paymentId: string; invoiceId: string; amount: number }[] = []
    const owedLeft = new Map(open.map((r) => [r.id, r.owed]))
    const allocate = async (total: number, method: string, note: string, isWallet: boolean) => {
      let left = total
      for (const inv of open) {
        if (left <= 0) break
        const part = Math.min(left, owedLeft.get(inv.id) ?? 0)
        if (part <= 0) continue
        const [row] = await tx
          .insert(payments)
          .values({ invoiceId: inv.id, paidOn: data.paidOn, amount: part, method, note, receivedBy: ctx.userId })
          .returning()
        created.push(row)
        owedLeft.set(inv.id, (owedLeft.get(inv.id) ?? 0) - part)
        left -= part
        if (isWallet) walletEntries.push({ paymentId: row.id, invoiceId: inv.id, amount: part })
        await syncDepositWithInvoice(tx, ctx, inv.id)
      }
    }
    await allocate(walletUse, 'wallet', 'Dùng số dư ví', true)
    await allocate(data.amount - toWallet, data.method, data.note ?? '', false)
    for (const w of walletEntries)
      await addWalletEntry(tx, {
        tenantId: lease.tenantId,
        facilityId,
        amount: -w.amount,
        kind: 'use_invoice',
        leaseId,
        invoiceId: w.invoiceId,
        paymentId: w.paymentId,
        date: data.paidOn,
        note: 'Dùng ví để gạch hoá đơn',
        sourceKey: `use_invoice:${w.paymentId}`,
      })
    if (toWallet > 0) {
      // Phiếu tiền mặt cuối cùng của lần thu là phiếu chạm trần nợ; tiền dư gắn với phiếu đó
      const lastCash = created.filter((p) => p.method !== 'wallet').at(-1)!
      await addWalletEntry(tx, {
        tenantId: lease.tenantId,
        facilityId,
        amount: toWallet,
        kind: 'overpay',
        leaseId,
        paymentId: lastCash.id,
        date: data.paidOn,
        note: 'Tiền khách trả dư vào ví',
        sourceKey: `overpay:${lastCash.id}`,
      })
    }
    await recordAuditBatch(tx, ctx, [
      ...created.map((row) => ({
        action: 'create' as const,
        entity: 'payment',
        entityId: row.id,
        facilityId,
        summary: row.method === 'wallet' ? 'Dùng số dư ví gạch hoá đơn' : 'Ghi nhận thanh toán theo hợp đồng',
        after: row,
      })),
      ...(toWallet > 0
        ? [
            {
              action: 'create' as const,
              entity: 'wallet',
              entityId: lease.tenantId,
              facilityId,
              summary: `Tiền dư ${toWallet.toLocaleString('vi-VN')} vào ví khách`,
              after: { amount: toWallet },
            },
          ]
        : []),
    ])
    return created
  })
}
/** Sửa một khoản thu tiền thuê hoặc khoản cọc đã hoàn tất: số tiền, ngày, hình thức, ghi chú. */
export const entryEditInput = z.object({
  date: z.iso.date(),
  amount: z.number().int().positive().safe(),
  method: z.enum(['cash', 'transfer', 'other']),
  note: z.string().trim().default(''),
})
export type EntryEditInput = z.input<typeof entryEditInput>

/** Sửa khoản thu tiền thuê: cùng trường như trên, ngày là ngày thu (paidOn). */
export const paymentEditInput = entryEditInput.extend({ paidOn: z.iso.date() }).omit({ date: true })
/**
 * Sửa khoản thu tiền thuê: số tiền phải lớn hơn 0 và không vượt phần còn nợ của hoá đơn (tổng hoá đơn trừ các khoản thu khác).
 * Mọi thay đổi có ghi nhật ký với trạng thái trước và sau.
 */
export async function updatePayment(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<void> {
  const parsed = paymentEditInput.safeParse(input)
  if (!parsed.success)
    throw new ValidationError(
      parsed.error.issues[0].message,
      Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? '_'), i.message])),
    )
  const data = parsed.data
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as DB
    const [before] = await tx.select().from(payments).where(eq(payments.id, id))
    if (!before) throw new NotFoundError()
    await tx.execute(sql`select id from invoices where id = ${before.invoiceId} for update`)
    const [inv] = await tx
      .select({ id: invoices.id, facilityId: invoices.facilityId, code: invoices.code })
      .from(invoices)
      .where(eq(invoices.id, before.invoiceId))
    if (!inv) throw new NotFoundError()
    assertCan(ctx, 'invoices', inv.facilityId)
    const [{ total }] = await tx
      .select({ total: sql<number>`coalesce(sum(${invoiceLines.amount}), 0)::float8` })
      .from(invoiceLines)
      .where(eq(invoiceLines.invoiceId, inv.id))
    const [{ others }] = await tx
      .select({ others: sql<number>`coalesce(sum(${payments.amount}), 0)::float8` })
      .from(payments)
      .where(and(eq(payments.invoiceId, inv.id), sql`${payments.id} <> ${id}`))
    const owed = total - others
    const [linked] = await tx
      .select({ id: tenantWalletEntries.id })
      .from(tenantWalletEntries)
      .where(eq(tenantWalletEntries.paymentId, id))
      .limit(1)
    if (before.method === 'carry')
      throw new ValidationError('Khoản gộp vào thanh lý không sửa được; muốn đổi thì bỏ duyệt hoá đơn thanh lý')
    if (before.method === 'wallet' || linked)
      throw new ValidationError('Khoản thu có liên quan đến ví khách: gỡ khoản thu rồi ghi lại, không sửa trực tiếp')
    if (data.amount > owed)
      throw new ValidationError(`Số tiền vượt phần còn nợ ${Math.max(owed, 0).toLocaleString('vi-VN')}`, {
        amount: 'Vượt phần còn nợ của hoá đơn',
      })
    const [after] = await tx
      .update(payments)
      .set({ paidOn: data.paidOn, amount: data.amount, method: data.method, note: data.note, updatedAt: new Date() })
      .where(eq(payments.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment',
      entityId: id,
      facilityId: inv.facilityId,
      summary: `Sửa khoản thu của ${inv.code}`,
      before,
      after,
    })
    await syncDepositWithInvoice(tx, ctx, inv.id)
  })
}
const paymentRemovalSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('to_wallet') }),
    z.object({ kind: z.literal('refund'), refundOn: z.iso.date() }),
    z.object({ kind: z.literal('mistake') }),
  ])
  .default({ kind: 'to_wallet' })

/** Phiếu nhập nhầm chỉ admin hoặc chính người lập phiếu trong cùng ngày (giờ Việt Nam) được xoá hẳn. */
const canDeleteAsMistake = (ctx: AccessContext, row: { receivedBy: string | null; createdAt: Date }) =>
  ctx.isAdmin || (row.receivedBy === ctx.userId && todayVN(row.createdAt) === todayVN())

/**
 * Gỡ một khoản thu: chuyển tiền vào ví khách (mặc định), trả lại khách (thu giữ ngày gốc, thêm chi) hoặc nhập nhầm
 * (xoá hẳn, rút tiền dư của phiếu). Khoản trả bằng ví luôn được trả lại ví; khoản gộp vào thanh lý không gỡ tay được.
 */
export async function removePayment(db: DB, ctx: AccessContext, paymentId: string, removal?: unknown): Promise<void> {
  const how: PaymentRemoval = parse(paymentRemovalSchema, removal)
  await db.transaction(async (tx0) => {
    const tx = tx0 as unknown as DB
    const [initial] = await tx.select().from(payments).where(eq(payments.id, paymentId))
    if (!initial) throw new NotFoundError()
    const inv = await getInvoice(tx, ctx, initial.invoiceId)
    const [lease] = await tx.select({ tenantId: leases.tenantId }).from(leases).where(eq(leases.id, inv.leaseId))
    if (!lease) throw new NotFoundError()
    // Cùng thứ tự khóa khách như settleRemovedPayments; sau khi chờ phải đọc lại phiếu.
    await tx.execute(sql`select id from tenants where id = ${lease.tenantId} for update`)
    const [row] = await tx.select().from(payments).where(eq(payments.id, paymentId))
    if (!row) throw new NotFoundError()
    // Nhập nhầm là xoá hẳn phiếu thu nên cần quyền Xoá; chuyển vào ví và trả lại khách chỉ cần quyền Dùng.
    if (how.kind === 'mistake' && row.method !== 'wallet') assertCanDelete(ctx, 'invoices', inv.facilityId)
    if (how.kind === 'mistake' && row.method !== 'wallet' && !canDeleteAsMistake(ctx, row))
      throw new ForbiddenError('Chỉ admin hoặc người lập phiếu trong cùng ngày được xoá phiếu nhập nhầm')
    await settleRemovedPayments(tx, ctx, [paymentId], how, `Gỡ khoản thu của ${inv.code}`)
    await tx.delete(payments).where(eq(payments.id, paymentId))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'payment',
      entityId: paymentId,
      facilityId: inv.facilityId,
      summary: `Gỡ khoản thu của ${inv.code} (${{ to_wallet: 'chuyển vào ví', refund: 'trả lại khách', mistake: 'nhập nhầm' }[how.kind]})`,
      before: row,
    })
    await syncDepositWithInvoice(tx, ctx, row.invoiceId)
  })
}

/** Thông tin cho popup gỡ phiếu: số dư ví hiện tại của khách, phiếu có gạch cọc không, người dùng có xoá nhập nhầm được không. */
export async function previewPaymentRemoval(db: DB, ctx: AccessContext, paymentId: string) {
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId))
  if (!row) throw new NotFoundError()
  const inv = await getInvoice(db, ctx, row.invoiceId, true)
  const [lease] = await db.select({ tenantId: leases.tenantId }).from(leases).where(eq(leases.id, inv.leaseId))
  const [deposit] = await db
    .select({ id: invoiceLines.id })
    .from(invoiceLines)
    .where(and(eq(invoiceLines.invoiceId, inv.id), eq(invoiceLines.type, 'deposit')))
    .limit(1)
  const amounts = (await readInvoiceAmounts(db, [inv.id])).get(inv.id)!
  // Tiền khách đưa dư đã vào ví cùng phiếu này: phiếu nhập nhầm thì phần này cũng mất.
  const overpaid = await db
    .select({ amount: tenantWalletEntries.amount })
    .from(tenantWalletEntries)
    .where(and(eq(tenantWalletEntries.paymentId, paymentId), eq(tenantWalletEntries.kind, 'overpay')))
  return {
    amount: row.amount,
    method: row.method,
    owed: Math.max(0, amounts.total - amounts.paid),
    overpay: overpaid.reduce((sum, entry) => sum + entry.amount, 0),
    walletBalance: lease ? await walletBalance(db, lease.tenantId) : 0,
    hasDeposit: !!deposit,
    canMistake: canDelete(ctx, 'invoices', inv.facilityId) && canDeleteAsMistake(ctx, row),
  }
}
