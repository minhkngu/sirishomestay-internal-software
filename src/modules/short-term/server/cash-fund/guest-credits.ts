import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import {
  facilities,
  shortTermCashCategories,
  shortTermCashTransactions,
  shortTermGuestCredits,
  shortTermGuestCreditUsages,
  shortTermStays,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanView,
  facilityScope,
  NotFoundError,
  type AccessContext,
  assertCanOnRecord,
  assertCanDeleteOnRecord,
} from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import { computeGuestCreditRemaining } from '../../domain/cash-fund'
import type { GuestCreditSource, GuestCreditUsageKind } from '../../domain/constants'
import { parseWithValidation } from '../stays/schemas'
import { cashFacilityOf } from './cash-facility'
import { applyGuestCreditSchema, createGuestCreditSchema, updateGuestCreditSchema } from './schemas'
import { creditCustomer, tenantOfStay } from './credit-customer'
import { lockGuestCredit } from './guest-credit-lock'
import { assertUuid } from './identifiers'

export type GuestCreditUsageItem = {
  id: string
  creditId: string
  kind: GuestCreditUsageKind
  amount: number
  usedOn: string
  stayId: string | null
  cashTransactionId: string | null
  note: string
  recordedBy: string
  recordedByName: string
  createdAt: string
}

export type GuestCreditItem = {
  id: string
  facilityId: string | null
  facilityCode: string | null
  facilityName: string | null
  stayId: string | null
  tenantId: string | null
  guestName: string
  guestContact: string
  source: GuestCreditSource
  sourceTransactionId: string | null
  originalAmount: number
  usedAmount: number
  remainingAmount: number
  occurredOn: string
  note: string
  recordedBy: string
  recordedByName: string
  createdAt: string
  usages: GuestCreditUsageItem[]
}

export async function listGuestCredits(db: DB, ctx: AccessContext): Promise<GuestCreditItem[]> {
  assertCanView(ctx, 'short_term_cash')
  const scope = facilityScope(ctx)
  const scopeCond =
    scope === 'all'
      ? undefined
      : scope.length === 0
        ? isNull(shortTermGuestCredits.facilityId)
        : or(isNull(shortTermGuestCredits.facilityId), inArray(shortTermGuestCredits.facilityId, scope))

  const credits = await db
    .select({
      id: shortTermGuestCredits.id,
      facilityId: shortTermGuestCredits.facilityId,
      facilityCode: facilities.code,
      facilityName: facilities.name,
      stayId: shortTermGuestCredits.stayId,
      tenantId: shortTermGuestCredits.tenantId,
      guestName: shortTermGuestCredits.guestName,
      guestContact: shortTermGuestCredits.guestContact,
      source: shortTermGuestCredits.source,
      sourceTransactionId: shortTermGuestCredits.sourceTransactionId,
      originalAmount: shortTermGuestCredits.originalAmount,
      occurredOn: shortTermGuestCredits.occurredOn,
      note: shortTermGuestCredits.note,
      recordedBy: shortTermGuestCredits.recordedBy,
      createdAt: shortTermGuestCredits.createdAt,
    })
    .from(shortTermGuestCredits)
    .leftJoin(facilities, eq(shortTermGuestCredits.facilityId, facilities.id))
    .where(and(eq(shortTermGuestCredits.isDemo, false), scopeCond))
    .orderBy(desc(shortTermGuestCredits.occurredOn), desc(shortTermGuestCredits.createdAt))

  if (credits.length === 0) return []

  const creditIds = credits.map((c) => c.id)
  const usages = await db
    .select()
    .from(shortTermGuestCreditUsages)
    .where(inArray(shortTermGuestCreditUsages.creditId, creditIds))
    .orderBy(desc(shortTermGuestCreditUsages.usedOn), desc(shortTermGuestCreditUsages.createdAt))

  const userIds = new Set<string>()
  for (const c of credits) userIds.add(c.recordedBy)
  for (const u of usages) userIds.add(u.recordedBy)

  const users =
    userIds.size > 0
      ? await db
          .select({ id: userProfiles.id, fullName: userProfiles.fullName })
          .from(userProfiles)
          .where(inArray(userProfiles.id, [...userIds]))
      : []
  const userMap = new Map(users.map((u) => [u.id, u.fullName]))

  const usagesByCredit = new Map<string, GuestCreditUsageItem[]>()
  for (const u of usages) {
    const item: GuestCreditUsageItem = {
      id: u.id,
      creditId: u.creditId,
      kind: u.kind,
      amount: u.amount,
      usedOn: u.usedOn,
      stayId: u.stayId,
      cashTransactionId: u.cashTransactionId,
      note: u.note,
      recordedBy: u.recordedBy,
      recordedByName: userMap.get(u.recordedBy) ?? 'Nhân viên',
      createdAt: u.createdAt.toISOString(),
    }
    const list = usagesByCredit.get(u.creditId)
    if (list) list.push(item)
    else usagesByCredit.set(u.creditId, [item])
  }

  return credits
    .map((c) => {
      const creditUsages = usagesByCredit.get(c.id) ?? []
      const remainingAmount = computeGuestCreditRemaining(c.originalAmount, creditUsages)
      return {
        id: c.id,
        facilityId: c.facilityId,
        facilityCode: c.facilityCode ?? null,
        facilityName: c.facilityName ?? null,
        stayId: c.stayId,
        tenantId: c.tenantId,
        guestName: c.guestName,
        guestContact: c.guestContact,
        source: c.source,
        sourceTransactionId: c.sourceTransactionId,
        originalAmount: c.originalAmount,
        usedAmount: c.originalAmount - remainingAmount,
        remainingAmount,
        occurredOn: c.occurredOn,
        note: c.note,
        recordedBy: c.recordedBy,
        recordedByName: userMap.get(c.recordedBy) ?? 'Nhân viên',
        createdAt: c.createdAt.toISOString(),
        usages: creditUsages,
      }
    })
    .sort((a, b) => {
      const aActive = a.remainingAmount > 0 ? 0 : 1
      const bActive = b.remainingAmount > 0 ? 0 : 1
      if (aActive !== bActive) return aActive - bActive
      return b.occurredOn.localeCompare(a.occurredOn)
    })
}

export async function createGuestCredit(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<typeof shortTermGuestCredits.$inferSelect> {
  const data = parseWithValidation(createGuestCreditSchema, input)
  const facilityId = cashFacilityOf(ctx, data.facilityId ?? null)
  assertCanOnRecord(ctx, 'short_term_cash', facilityId, 'all_facilities')
  return db.transaction(async (tx) => {
    if (facilityId) {
      const [fac] = await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, facilityId))
      if (!fac) throw new NotFoundError()
    }

    if (data.stayId) {
      const [st] = await tx
        .select({ id: shortTermStays.id, facilityId: shortTermStays.facilityId })
        .from(shortTermStays)
        .where(eq(shortTermStays.id, data.stayId))
      if (!st || (facilityId && st.facilityId && st.facilityId !== facilityId)) {
        throw new ValidationError('Lượt ở ngắn hạn không thuộc cơ sở đã chọn', {
          stayId: 'Lượt ở ngắn hạn không thuộc cơ sở đã chọn',
        })
      }
    }

    const picked = data.tenantId ? await creditCustomer(tx, ctx, data.tenantId) : null
    const tenantId = data.tenantId ?? (data.stayId ? await tenantOfStay(tx, data.stayId) : null)

    const [row] = await tx
      .insert(shortTermGuestCredits)
      .values({
        facilityId: facilityId,
        stayId: data.stayId ?? null,
        tenantId,
        guestName: data.guestName,
        guestContact: data.guestContact || (picked?.contact ?? ''),
        source: data.source,
        originalAmount: data.originalAmount,
        occurredOn: data.occurredOn,
        note: data.note,
        recordedBy: ctx.userId,
      })
      .returning()

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_guest_credit',
      summary: 'Ghi nhận tiền dư của khách ngắn hạn',
      entityId: row.id,
      after: row,
    })
    return row
  })
}

/**
 * Sửa khoản tiền dư: tên, liên hệ, số tiền, ngày, ghi chú. Số tiền không được nhỏ hơn phần đã dùng;
 * khoản sinh từ giao dịch thu tiền mặt (tiền thối) giữ nguyên số tiền và ngày, chỉ sửa tên, liên hệ, ghi chú.
 */
export async function updateGuestCredit(
  db: DB,
  ctx: AccessContext,
  creditId: string,
  input: unknown,
): Promise<typeof shortTermGuestCredits.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(creditId)
  const data = parseWithValidation(updateGuestCreditSchema, input)
  return db.transaction(async (tx) => {
    await lockGuestCredit(tx, creditId)
    const [before] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, creditId))
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    const usages = await tx
      .select({ amount: shortTermGuestCreditUsages.amount })
      .from(shortTermGuestCreditUsages)
      .where(eq(shortTermGuestCreditUsages.creditId, creditId))
    const used = usages.reduce((sum, u) => sum + u.amount, 0)
    const fromCash = !!before.sourceTransactionId
    const amount = fromCash ? before.originalAmount : data.originalAmount
    if (amount < used)
      throw new ValidationError('Số tiền không được nhỏ hơn phần đã sử dụng', {
        originalAmount: 'Số tiền không được nhỏ hơn phần đã sử dụng',
      })
    const [row] = await tx
      .update(shortTermGuestCredits)
      .set({
        guestName: data.guestName,
        guestContact: data.guestContact,
        note: data.note,
        originalAmount: amount,
        occurredOn: fromCash ? before.occurredOn : data.occurredOn,
        updatedAt: new Date(),
      })
      .where(eq(shortTermGuestCredits.id, creditId))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_guest_credit',
      summary: 'Sửa khoản tiền dư của khách ngắn hạn',
      entityId: creditId,
      before,
      after: row,
    })
    return row
  })
}

export async function applyGuestCredit(
  db: DB,
  ctx: AccessContext,
  creditId: string,
  input: unknown,
): Promise<typeof shortTermGuestCreditUsages.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(creditId)
  const data = parseWithValidation(applyGuestCreditSchema, input)

  return db.transaction(async (tx) => {
    await lockGuestCredit(tx, creditId)
    const [credit] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, creditId))
    if (!credit) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', credit.facilityId ?? null, 'all_facilities')

    const existingUsages = await tx
      .select({ amount: shortTermGuestCreditUsages.amount })
      .from(shortTermGuestCreditUsages)
      .where(eq(shortTermGuestCreditUsages.creditId, creditId))

    const remaining = computeGuestCreditRemaining(credit.originalAmount, existingUsages)
    if (data.amount > remaining) {
      throw new ValidationError('Số tiền vượt quá số dư còn lại của khách', {
        amount: 'Số tiền vượt quá số dư còn lại của khách',
      })
    }

    if (data.stayId) {
      const [st] = await tx
        .select({ id: shortTermStays.id, facilityId: shortTermStays.facilityId })
        .from(shortTermStays)
        .where(eq(shortTermStays.id, data.stayId))
      if (!st || (credit.facilityId && st.facilityId && st.facilityId !== credit.facilityId)) {
        throw new ValidationError('Lượt ở ngắn hạn không thuộc cơ sở đã chọn', {
          stayId: 'Lượt ở ngắn hạn không thuộc cơ sở đã chọn',
        })
      }
    }

    let cashTransactionId: string | null = null
    if (data.kind === 'refund_cash') {
      const [outCat] = await tx
        .select({ id: shortTermCashCategories.id })
        .from(shortTermCashCategories)
        .where(eq(shortTermCashCategories.direction, 'out'))
        .orderBy(desc(shortTermCashCategories.isActive), asc(shortTermCashCategories.sortOrder))
        .limit(1)
      if (!outCat) {
        throw new ValidationError('Chưa có danh mục chi tiền mặt để hoàn tiền từ quỹ')
      }

      const [cashTx] = await tx
        .insert(shortTermCashTransactions)
        .values({
          kind: 'cash_out',
          amount: data.amount,
          occurredOn: data.usedOn,
          facilityId: credit.facilityId,
          stayId: data.stayId ?? credit.stayId,
          categoryId: outCat.id,
          note: data.note
            ? `Hoàn tiền dư cho ${credit.guestName}: ${data.note}`
            : `Hoàn tiền dư cho ${credit.guestName}`,
          recordedBy: ctx.userId,
        })
        .returning()
      cashTransactionId = cashTx.id
    }

    const [usage] = await tx
      .insert(shortTermGuestCreditUsages)
      .values({
        creditId,
        kind: data.kind,
        amount: data.amount,
        usedOn: data.usedOn,
        stayId: data.stayId ?? null,
        cashTransactionId,
        note: data.note,
        recordedBy: ctx.userId,
      })
      .returning()

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_guest_credit_usage',
      summary: 'Sử dụng / hoàn tiền dư của khách',
      entityId: usage.id,
      after: usage,
    })
    return usage
  })
}

export async function deleteGuestCreditUsage(db: DB, ctx: AccessContext, usageId: string): Promise<void> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(usageId)
  await db.transaction(async (tx) => {
    const [initial] = await tx
      .select()
      .from(shortTermGuestCreditUsages)
      .where(eq(shortTermGuestCreditUsages.id, usageId))
    if (!initial) throw new NotFoundError()
    await lockGuestCredit(tx, initial.creditId)
    const [usage] = await tx.select().from(shortTermGuestCreditUsages).where(eq(shortTermGuestCreditUsages.id, usageId))
    if (!usage) throw new NotFoundError()

    const [credit] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, usage.creditId))
    if (!credit) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', credit.facilityId ?? null, 'all_facilities')
    assertCanDeleteOnRecord(ctx, 'short_term_cash', credit.facilityId ?? null, 'all_facilities')

    await tx.delete(shortTermGuestCreditUsages).where(eq(shortTermGuestCreditUsages.id, usageId))
    if (usage.cashTransactionId) {
      await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, usage.cashTransactionId))
    }

    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'short_term_guest_credit_usage',
      summary: 'Xoá lịch sử sử dụng / hoàn tiền dư của khách',
      entityId: usageId,
      before: usage,
    })
  })
}

export async function deleteGuestCredit(db: DB, ctx: AccessContext, creditId: string): Promise<void> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(creditId)
  await db.transaction(async (tx) => {
    await lockGuestCredit(tx, creditId)
    const [before] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, creditId))
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    assertCanDeleteOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')

    const [usage] = await tx
      .select({ id: shortTermGuestCreditUsages.id })
      .from(shortTermGuestCreditUsages)
      .where(eq(shortTermGuestCreditUsages.creditId, creditId))
      .limit(1)
    if (usage) {
      throw new ValidationError('Hãy xoá lịch sử sử dụng/hoàn trước khi xoá khoản tiền dư')
    }

    if (before.sourceTransactionId) {
      const [src] = await tx
        .select({
          id: shortTermCashTransactions.id,
          changeReturnCreditId: shortTermCashTransactions.changeReturnCreditId,
        })
        .from(shortTermCashTransactions)
        .where(eq(shortTermCashTransactions.id, before.sourceTransactionId))
      if (src && src.changeReturnCreditId === creditId) {
        throw new ValidationError(
          'Khoản tiền dư này gắn với giao dịch thu tiền mặt — hãy dùng "Huỷ thối" ở giao dịch gốc',
        )
      }
    }

    await tx.delete(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, creditId))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'short_term_guest_credit',
      summary: 'Xoá khoản tiền dư của khách ngắn hạn',
      entityId: creditId,
      before,
    })
  })
}
