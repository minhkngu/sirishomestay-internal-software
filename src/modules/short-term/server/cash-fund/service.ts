import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import {
  facilities,
  rooms,
  shortTermCashCategories,
  shortTermCashTransactions,
  shortTermGuests,
  shortTermStays,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import { assertCan, can, facilityScope, ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import { computeCashFundSummary, type CashFundCalcRow, type CashFundSummary } from '../../domain/cash-fund'
import type { CashCategoryDirection, CashTransactionKind, ReimbursementMethod } from '../../domain/constants'
import { parseWithValidation } from '../stays/schemas'
import {
  createCashCategorySchema,
  createCashTransactionSchema,
  reimburseStaffAdvanceSchema,
  updateCashCategorySchema,
  updateCashTransactionSchema,
} from './schemas'

export type CashCategoryRow = typeof shortTermCashCategories.$inferSelect

export type CashTransactionItem = {
  id: string
  kind: CashTransactionKind
  amount: number
  occurredOn: string
  facilityId: string | null
  facilityCode: string | null
  facilityName: string | null
  roomId: string | null
  roomCode: string | null
  stayId: string | null
  guestName: string | null
  categoryId: string | null
  categoryName: string | null
  categoryDirection: CashCategoryDirection | null
  note: string
  advancedByUserId: string | null
  advancedByName: string | null
  reimbursedAt: string | null
  reimbursedOn: string | null
  reimbursedBy: string | null
  reimbursedByName: string | null
  reimbursementMethod: ReimbursementMethod | null
  reimbursementNote: string
  recordedBy: string
  recordedByName: string
  createdAt: string
}

export type CashFundStaffItem = {
  id: string
  fullName: string
  email: string
}

export type CashFundOverview = {
  summary: CashFundSummary
  transactions: CashTransactionItem[]
  advances: CashTransactionItem[]
}

const DUP_CATEGORY = 'Nội dung thu/chi này đã tồn tại'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function assertUuid(id: string): string {
  if (!UUID_RE.test(id)) throw new NotFoundError()
  return id
}

async function categoryNameTaken(
  db: Pick<DB, 'select'>,
  direction: CashCategoryDirection,
  name: string,
  exceptId?: string,
): Promise<boolean> {
  const cond = and(
    eq(shortTermCashCategories.direction, direction),
    sql`lower(${shortTermCashCategories.name}) = lower(${name})`,
  )
  const [row] = await db
    .select({ id: shortTermCashCategories.id })
    .from(shortTermCashCategories)
    .where(exceptId ? and(cond, ne(shortTermCashCategories.id, exceptId)) : cond)
  return !!row
}

export async function listCashCategories(
  db: DB,
  ctx: AccessContext,
  opts: { includeInactive?: boolean; direction?: CashCategoryDirection } = {},
): Promise<CashCategoryRow[]> {
  if (!can(ctx, 'short_term_cash') && !can(ctx, 'settings')) {
    throw new ForbiddenError()
  }
  const conditions = []
  if (!opts.includeInactive) conditions.push(eq(shortTermCashCategories.isActive, true))
  if (opts.direction) conditions.push(eq(shortTermCashCategories.direction, opts.direction))
  const q = db.select().from(shortTermCashCategories)
  return (conditions.length > 0 ? q.where(and(...conditions)) : q).orderBy(
    asc(shortTermCashCategories.direction),
    asc(shortTermCashCategories.sortOrder),
    asc(shortTermCashCategories.name),
  )
}

export async function createCashCategory(db: DB, ctx: AccessContext, input: unknown): Promise<CashCategoryRow> {
  assertCan(ctx, 'settings')
  const data = parseWithValidation(createCashCategorySchema, input)
  return db.transaction(async (tx) => {
    if (await categoryNameTaken(tx, data.direction, data.name)) {
      throw new ValidationError(DUP_CATEGORY, { name: DUP_CATEGORY })
    }
    const [row] = await tx
      .insert(shortTermCashCategories)
      .values({
        direction: data.direction,
        name: data.name,
        sortOrder: data.sortOrder,
        isActive: true,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_cash_category',
      summary: 'Thêm nội dung thu/chi quỹ ngắn hạn',
      entityId: row.id,
      after: row,
    })
    return row
  })
}

export async function updateCashCategory(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<CashCategoryRow> {
  assertCan(ctx, 'settings')
  assertUuid(id)
  const data = parseWithValidation(updateCashCategorySchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashCategories).where(eq(shortTermCashCategories.id, id))
    if (!before) throw new NotFoundError()
    if (data.name && (await categoryNameTaken(tx, before.direction, data.name, id))) {
      throw new ValidationError(DUP_CATEGORY, { name: DUP_CATEGORY })
    }
    const [after] = await tx
      .update(shortTermCashCategories)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashCategories.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_category',
      summary: 'Cập nhật nội dung thu/chi quỹ ngắn hạn',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function listCashFundStaff(db: DB, ctx: AccessContext): Promise<CashFundStaffItem[]> {
  assertCan(ctx, 'short_term_cash')
  return db
    .select({
      id: userProfiles.id,
      fullName: userProfiles.fullName,
      email: userProfiles.email,
    })
    .from(userProfiles)
    .where(eq(userProfiles.isActive, true))
    .orderBy(asc(userProfiles.fullName))
}

export async function listCashFundOverview(
  db: DB,
  ctx: AccessContext,
  opts: { month?: string; facilityId?: string; kind?: CashTransactionKind } = {},
): Promise<CashFundOverview> {
  assertCan(ctx, 'short_term_cash')
  const scope = facilityScope(ctx)
  if (scope !== 'all' && opts.facilityId && !scope.includes(opts.facilityId)) {
    throw new NotFoundError()
  }

  const scopeCond =
    scope === 'all'
      ? undefined
      : scope.length === 0
        ? isNull(shortTermCashTransactions.facilityId)
        : or(isNull(shortTermCashTransactions.facilityId), inArray(shortTermCashTransactions.facilityId, scope))

  const rows = await db
    .select({
      id: shortTermCashTransactions.id,
      kind: shortTermCashTransactions.kind,
      amount: shortTermCashTransactions.amount,
      occurredOn: shortTermCashTransactions.occurredOn,
      facilityId: shortTermCashTransactions.facilityId,
      facilityCode: facilities.code,
      facilityName: facilities.name,
      roomId: shortTermCashTransactions.roomId,
      roomCode: rooms.code,
      stayId: shortTermCashTransactions.stayId,
      categoryId: shortTermCashTransactions.categoryId,
      categoryName: shortTermCashCategories.name,
      categoryDirection: shortTermCashCategories.direction,
      note: shortTermCashTransactions.note,
      advancedByUserId: shortTermCashTransactions.advancedByUserId,
      reimbursedAt: shortTermCashTransactions.reimbursedAt,
      reimbursedOn: shortTermCashTransactions.reimbursedOn,
      reimbursedBy: shortTermCashTransactions.reimbursedBy,
      reimbursementMethod: shortTermCashTransactions.reimbursementMethod,
      reimbursementNote: shortTermCashTransactions.reimbursementNote,
      recordedBy: shortTermCashTransactions.recordedBy,
      createdAt: shortTermCashTransactions.createdAt,
    })
    .from(shortTermCashTransactions)
    .leftJoin(facilities, eq(shortTermCashTransactions.facilityId, facilities.id))
    .leftJoin(rooms, eq(shortTermCashTransactions.roomId, rooms.id))
    .leftJoin(shortTermCashCategories, eq(shortTermCashTransactions.categoryId, shortTermCashCategories.id))
    .where(and(eq(shortTermCashTransactions.isDemo, false), scopeCond))
    .orderBy(desc(shortTermCashTransactions.occurredOn), desc(shortTermCashTransactions.createdAt))

  const userIds = new Set<string>()
  const stayIds = new Set<string>()
  for (const r of rows) {
    userIds.add(r.recordedBy)
    if (r.advancedByUserId) userIds.add(r.advancedByUserId)
    if (r.reimbursedBy) userIds.add(r.reimbursedBy)
    if (r.stayId) stayIds.add(r.stayId)
  }

  const [users, guests] = await Promise.all([
    userIds.size > 0
      ? db
          .select({ id: userProfiles.id, fullName: userProfiles.fullName })
          .from(userProfiles)
          .where(inArray(userProfiles.id, [...userIds]))
      : Promise.resolve([]),
    stayIds.size > 0
      ? db
          .select({
            stayId: shortTermGuests.stayId,
            fullName: shortTermGuests.fullName,
            isPrimary: shortTermGuests.isPrimary,
          })
          .from(shortTermGuests)
          .where(inArray(shortTermGuests.stayId, [...stayIds]))
      : Promise.resolve([]),
  ])

  const userNameMap = new Map(users.map((u) => [u.id, u.fullName]))
  const guestNameMap = new Map<string, string>()
  for (const g of guests) {
    if (g.isPrimary || !guestNameMap.has(g.stayId)) {
      guestNameMap.set(g.stayId, g.fullName)
    }
  }

  const allItems: CashTransactionItem[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    amount: r.amount,
    occurredOn: r.occurredOn,
    facilityId: r.facilityId,
    facilityCode: r.facilityCode ?? null,
    facilityName: r.facilityName ?? null,
    roomId: r.roomId,
    roomCode: r.roomCode ?? null,
    stayId: r.stayId,
    guestName: r.stayId ? (guestNameMap.get(r.stayId) ?? null) : null,
    categoryId: r.categoryId,
    categoryName: r.categoryName ?? null,
    categoryDirection: r.categoryDirection ?? null,
    note: r.note,
    advancedByUserId: r.advancedByUserId,
    advancedByName: r.advancedByUserId ? (userNameMap.get(r.advancedByUserId) ?? null) : null,
    reimbursedAt: r.reimbursedAt ? r.reimbursedAt.toISOString() : null,
    reimbursedOn: r.reimbursedOn,
    reimbursedBy: r.reimbursedBy,
    reimbursedByName: r.reimbursedBy ? (userNameMap.get(r.reimbursedBy) ?? null) : null,
    reimbursementMethod: r.reimbursementMethod ?? null,
    reimbursementNote: r.reimbursementNote,
    recordedBy: r.recordedBy,
    recordedByName: userNameMap.get(r.recordedBy) ?? 'Nhân viên',
    createdAt: r.createdAt.toISOString(),
  }))

  const filteredItems = allItems.filter((item) => {
    if (opts.month && opts.month !== 'all' && !item.occurredOn.startsWith(opts.month)) return false
    if (opts.facilityId && item.facilityId !== opts.facilityId) return false
    if (opts.kind && item.kind !== opts.kind) return false
    return true
  })

  const toCalc = (t: CashTransactionItem): CashFundCalcRow => ({
    kind: t.kind,
    amount: t.amount,
    facilityId: t.facilityId,
    facilityCode: t.facilityCode,
    facilityName: t.facilityName,
    advancedByUserId: t.advancedByUserId,
    advancedByName: t.advancedByName,
    reimbursedAt: t.reimbursedAt,
    reimbursementMethod: t.reimbursementMethod,
  })

  const summary = computeCashFundSummary(allItems.map(toCalc), filteredItems.map(toCalc))

  const advances = allItems
    .filter((t) => t.kind === 'staff_advance')
    .sort((a, b) => {
      const aPending = a.reimbursedAt === null ? 0 : 1
      const bPending = b.reimbursedAt === null ? 0 : 1
      if (aPending !== bPending) return aPending - bPending
      return b.occurredOn.localeCompare(a.occurredOn)
    })

  return {
    summary,
    transactions: filteredItems,
    advances,
  }
}

type NormalizedTxPayload = {
  kind: CashTransactionKind
  amount: number
  occurredOn: string
  facilityId: string | null
  roomId: string | null
  stayId: string | null
  categoryId: string | null
  note: string
  advancedByUserId: string | null
}

async function validateAndNormalizeTx(
  tx: Pick<DB, 'select'>,
  ctx: AccessContext,
  data: ReturnType<typeof createCashTransactionSchema.parse>,
  existingCategoryId?: string | null,
): Promise<NormalizedTxPayload> {
  const isFundOp = data.kind === 'fund_topup' || data.kind === 'fund_withdraw'

  if (isFundOp) {
    if (data.facilityId) {
      assertCan(ctx, 'short_term_cash', data.facilityId)
      const [fac] = await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, data.facilityId))
      if (!fac) throw new NotFoundError()
    }
    return {
      kind: data.kind,
      amount: data.amount,
      occurredOn: data.occurredOn,
      facilityId: data.facilityId ?? null,
      roomId: null,
      stayId: null,
      categoryId: null,
      note: data.note,
      advancedByUserId: null,
    }
  }

  if (!data.facilityId) {
    throw new ValidationError('Chọn cơ sở / toà', { facilityId: 'Chọn cơ sở / toà' })
  }
  assertCan(ctx, 'short_term_cash', data.facilityId)
  const [fac] = await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, data.facilityId))
  if (!fac) throw new NotFoundError()

  if (!data.categoryId) {
    throw new ValidationError('Chọn nội dung thu/chi', { categoryId: 'Chọn nội dung thu/chi' })
  }
  const expectedDir: CashCategoryDirection = data.kind === 'cash_in' ? 'in' : 'out'
  const [cat] = await tx.select().from(shortTermCashCategories).where(eq(shortTermCashCategories.id, data.categoryId))
  if (!cat) {
    throw new ValidationError('Nội dung thu/chi không tồn tại', { categoryId: 'Nội dung thu/chi không tồn tại' })
  }
  if (cat.direction !== expectedDir) {
    throw new ValidationError('Nội dung không khớp loại thu/chi', {
      categoryId: 'Nội dung không khớp loại thu/chi',
    })
  }
  if (!cat.isActive && cat.id !== existingCategoryId) {
    throw new ValidationError('Nội dung này đã ngừng sử dụng', { categoryId: 'Nội dung này đã ngừng sử dụng' })
  }

  let roomId = data.roomId ?? null
  if (roomId) {
    const [rm] = await tx.select({ id: rooms.id, facilityId: rooms.facilityId }).from(rooms).where(eq(rooms.id, roomId))
    if (!rm || rm.facilityId !== data.facilityId) {
      throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không thuộc cơ sở đã chọn' })
    }
  }

  const stayId = data.stayId ?? null
  if (stayId) {
    const [st] = await tx
      .select({ id: shortTermStays.id, facilityId: shortTermStays.facilityId, roomId: shortTermStays.roomId })
      .from(shortTermStays)
      .where(eq(shortTermStays.id, stayId))
    if (!st || st.facilityId !== data.facilityId) {
      throw new ValidationError('Khách ngắn hạn không thuộc cơ sở đã chọn', {
        stayId: 'Khách ngắn hạn không thuộc cơ sở đã chọn',
      })
    }
    if (!roomId) roomId = st.roomId
  }

  let advancedByUserId: string | null = null
  if (data.kind === 'staff_advance') {
    const targetUserId = data.advancedByUserId ?? ctx.userId
    const [staff] = await tx
      .select({ id: userProfiles.id, isActive: userProfiles.isActive })
      .from(userProfiles)
      .where(eq(userProfiles.id, targetUserId))
    if (!staff || !staff.isActive) {
      throw new ValidationError('Nhân viên ứng tiền không hợp lệ', {
        advancedByUserId: 'Nhân viên ứng tiền không hợp lệ',
      })
    }
    advancedByUserId = staff.id
  }

  return {
    kind: data.kind,
    amount: data.amount,
    occurredOn: data.occurredOn,
    facilityId: data.facilityId,
    roomId,
    stayId,
    categoryId: cat.id,
    note: data.note,
    advancedByUserId,
  }
}

export async function createCashTransaction(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  const data = parseWithValidation(createCashTransactionSchema, input)
  return db.transaction(async (tx) => {
    const payload = await validateAndNormalizeTx(tx, ctx, data)
    const [row] = await tx
      .insert(shortTermCashTransactions)
      .values({
        ...payload,
        recordedBy: ctx.userId,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_cash_transaction',
      summary: 'Ghi nhận giao dịch quỹ tiền mặt ngắn hạn',
      entityId: row.id,
      after: row,
    })
    return row
  })
}

export async function updateCashTransaction(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(updateCashTransactionSchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)

    if (before.kind === 'staff_advance' && before.reimbursedAt && data.kind !== 'staff_advance') {
      throw new ValidationError('Cần huỷ trạng thái đã hoàn trước khi đổi loại giao dịch')
    }

    const payload = await validateAndNormalizeTx(tx, ctx, data, before.categoryId)
    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        ...payload,
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Cập nhật giao dịch quỹ tiền mặt ngắn hạn',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function reimburseStaffAdvance(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(reimburseStaffAdvanceSchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)
    if (before.kind !== 'staff_advance') {
      throw new ValidationError('Chỉ áp dụng hoàn ứng cho giao dịch nhân viên ứng tiền')
    }
    if (before.reimbursedAt) {
      throw new ValidationError('Khoản ứng này đã được hoàn trước đó')
    }
    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        reimbursedAt: new Date(),
        reimbursedOn: data.reimbursedOn ?? todayVN(),
        reimbursedBy: ctx.userId,
        reimbursementMethod: data.reimbursementMethod,
        reimbursementNote: data.reimbursementNote,
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Hoàn tiền cho nhân viên ứng',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function undoReimburseStaffAdvance(
  db: DB,
  ctx: AccessContext,
  id: string,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)
    if (before.kind !== 'staff_advance' || !before.reimbursedAt) {
      throw new ValidationError('Khoản ứng này chưa được hoàn')
    }
    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        reimbursedAt: null,
        reimbursedOn: null,
        reimbursedBy: null,
        reimbursementMethod: null,
        reimbursementNote: '',
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Huỷ trạng thái đã hoàn tiền nhân viên ứng',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function deleteCashTransaction(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)
    await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'short_term_cash_transaction',
      summary: 'Xoá giao dịch quỹ tiền mặt ngắn hạn',
      entityId: id,
      before,
    })
  })
}
