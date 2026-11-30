import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import {
  facilities,
  rooms,
  shortTermCashCategories,
  shortTermCashTransactions,
  shortTermGuestCredits,
  shortTermGuestCreditUsages,
  shortTermGuests,
  shortTermStays,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  facilityScope,
  ForbiddenError,
  NotFoundError,
  type AccessContext,
  assertCanView,
} from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import {
  computeCashFundSummary,
  computeGuestCreditRemaining,
  type CashFundCalcRow,
  type CashFundSummary,
} from '../../domain/cash-fund'
import type {
  CashCategoryDirection,
  CashFundStatus,
  CashTransactionKind,
  ChangeReturnMethod,
  GuestCreditSource,
  GuestCreditUsageKind,
  ReimbursementMethod,
} from '../../domain/constants'
import { parseWithValidation } from '../stays/schemas'
import {
  collectBoxCashSchema,
  createCashCategorySchema,
  createCashTransactionSchema,
  createGuestCreditSchema,
  updateGuestCreditSchema,
  reimburseStaffAdvanceSchema,
  returnCashChangeSchema,
  updateCashCategorySchema,
  updateCashTransactionSchema,
  applyGuestCreditSchema,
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
  /** Khoản chi mua hàng: id tài sản của món hàng. */
  assetId: string | null
  /** Chi sửa chữa: id sự cố. */
  incidentId: string | null
  advancedByUserId: string | null
  advancedByName: string | null
  reimbursedAt: string | null
  reimbursedOn: string | null
  reimbursedBy: string | null
  reimbursedByName: string | null
  reimbursementMethod: ReimbursementMethod | null
  reimbursementNote: string
  fundStatus: CashFundStatus
  collectedAt: string | null
  collectedOn: string | null
  collectedBy: string | null
  collectedByName: string | null
  changeDueAmount: number
  changeReturnedAt: string | null
  changeReturnedOn: string | null
  changeReturnedBy: string | null
  changeReturnedByName: string | null
  changeReturnMethod: ChangeReturnMethod | null
  changeReturnStaffId: string | null
  changeReturnStaffName: string | null
  changeReturnAdvanceTxId: string | null
  changeReturnCreditId: string | null
  recordedBy: string
  recordedByName: string
  createdAt: string
}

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

export type CashFundStaffItem = {
  id: string
  fullName: string
  email: string
}

export type CashFundOverview = {
  summary: CashFundSummary
  transactions: CashTransactionItem[]
  advances: CashTransactionItem[]
  pendingBoxOrChange: CashTransactionItem[]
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
  assertCanView(ctx, 'short_term_cash')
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
  if (!ctx.isAdmin) throw new ForbiddenError()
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
  if (!ctx.isAdmin) throw new ForbiddenError()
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
  assertCanView(ctx, 'short_term_cash')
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

/** Mọi khoản chi (mọi tháng) đã gắn vào sự cố hoặc món hàng, theo id sự cố / id tài sản. */
export async function listCashLinkHistory(
  db: DB,
  ctx: AccessContext,
  opts: { incidentIds: string[]; assetIds: string[] },
): Promise<Record<string, { occurredOn: string; amount: number; note: string }[]>> {
  assertCanView(ctx, 'short_term_cash')
  const scope = facilityScope(ctx)
  const links = [
    opts.incidentIds.length ? inArray(shortTermCashTransactions.incidentId, opts.incidentIds) : undefined,
    opts.assetIds.length ? inArray(shortTermCashTransactions.assetId, opts.assetIds) : undefined,
  ].filter((c) => c !== undefined)
  if (!links.length) return {}
  const scopeCond =
    scope === 'all'
      ? undefined
      : scope.length === 0
        ? isNull(shortTermCashTransactions.facilityId)
        : or(isNull(shortTermCashTransactions.facilityId), inArray(shortTermCashTransactions.facilityId, scope))
  const rows = await db
    .select({
      incidentId: shortTermCashTransactions.incidentId,
      assetId: shortTermCashTransactions.assetId,
      occurredOn: shortTermCashTransactions.occurredOn,
      amount: shortTermCashTransactions.amount,
      note: shortTermCashTransactions.note,
    })
    .from(shortTermCashTransactions)
    .where(and(eq(shortTermCashTransactions.kind, 'cash_out'), or(...links), scopeCond))
    .orderBy(asc(shortTermCashTransactions.occurredOn), asc(shortTermCashTransactions.createdAt))
  const out: Record<string, { occurredOn: string; amount: number; note: string }[]> = {}
  for (const r of rows) {
    const key = r.assetId ?? r.incidentId
    if (key) (out[key] ??= []).push({ occurredOn: r.occurredOn, amount: r.amount, note: r.note })
  }
  return out
}

export async function listCashFundOverview(
  db: DB,
  ctx: AccessContext,
  opts: { month?: string; facilityId?: string; kind?: CashTransactionKind } = {},
): Promise<CashFundOverview> {
  assertCanView(ctx, 'short_term_cash')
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
      assetId: shortTermCashTransactions.assetId,
      incidentId: shortTermCashTransactions.incidentId,
      advancedByUserId: shortTermCashTransactions.advancedByUserId,
      reimbursedAt: shortTermCashTransactions.reimbursedAt,
      reimbursedOn: shortTermCashTransactions.reimbursedOn,
      reimbursedBy: shortTermCashTransactions.reimbursedBy,
      reimbursementMethod: shortTermCashTransactions.reimbursementMethod,
      reimbursementNote: shortTermCashTransactions.reimbursementNote,
      fundStatus: shortTermCashTransactions.fundStatus,
      collectedAt: shortTermCashTransactions.collectedAt,
      collectedOn: shortTermCashTransactions.collectedOn,
      collectedBy: shortTermCashTransactions.collectedBy,
      changeDueAmount: shortTermCashTransactions.changeDueAmount,
      changeReturnedAt: shortTermCashTransactions.changeReturnedAt,
      changeReturnedOn: shortTermCashTransactions.changeReturnedOn,
      changeReturnedBy: shortTermCashTransactions.changeReturnedBy,
      changeReturnMethod: shortTermCashTransactions.changeReturnMethod,
      changeReturnStaffId: shortTermCashTransactions.changeReturnStaffId,
      changeReturnAdvanceTxId: shortTermCashTransactions.changeReturnAdvanceTxId,
      changeReturnCreditId: shortTermCashTransactions.changeReturnCreditId,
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
    if (r.collectedBy) userIds.add(r.collectedBy)
    if (r.changeReturnedBy) userIds.add(r.changeReturnedBy)
    if (r.changeReturnStaffId) userIds.add(r.changeReturnStaffId)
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
    assetId: r.assetId,
    incidentId: r.incidentId,
    advancedByUserId: r.advancedByUserId,
    advancedByName: r.advancedByUserId ? (userNameMap.get(r.advancedByUserId) ?? null) : null,
    reimbursedAt: r.reimbursedAt ? r.reimbursedAt.toISOString() : null,
    reimbursedOn: r.reimbursedOn,
    reimbursedBy: r.reimbursedBy,
    reimbursedByName: r.reimbursedBy ? (userNameMap.get(r.reimbursedBy) ?? null) : null,
    reimbursementMethod: r.reimbursementMethod ?? null,
    reimbursementNote: r.reimbursementNote,
    fundStatus: r.fundStatus,
    collectedAt: r.collectedAt ? r.collectedAt.toISOString() : null,
    collectedOn: r.collectedOn,
    collectedBy: r.collectedBy,
    collectedByName: r.collectedBy ? (userNameMap.get(r.collectedBy) ?? null) : null,
    changeDueAmount: r.changeDueAmount,
    changeReturnedAt: r.changeReturnedAt ? r.changeReturnedAt.toISOString() : null,
    changeReturnedOn: r.changeReturnedOn,
    changeReturnedBy: r.changeReturnedBy,
    changeReturnedByName: r.changeReturnedBy ? (userNameMap.get(r.changeReturnedBy) ?? null) : null,
    changeReturnMethod: r.changeReturnMethod ?? null,
    changeReturnStaffId: r.changeReturnStaffId,
    changeReturnStaffName: r.changeReturnStaffId ? (userNameMap.get(r.changeReturnStaffId) ?? null) : null,
    changeReturnAdvanceTxId: r.changeReturnAdvanceTxId,
    changeReturnCreditId: r.changeReturnCreditId,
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
    fundStatus: t.fundStatus,
    changeDueAmount: t.changeDueAmount,
    changeReturnedAt: t.changeReturnedAt,
    changeReturnMethod: t.changeReturnMethod,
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

  const pendingBoxOrChange = allItems.filter(
    (t) =>
      t.kind === 'cash_in' && (t.fundStatus === 'in_box' || (t.changeDueAmount > 0 && t.changeReturnedAt === null)),
  )

  return {
    summary,
    transactions: filteredItems,
    advances,
    pendingBoxOrChange,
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
  incidentId: string | null
  note: string
  advancedByUserId: string | null
  fundStatus: CashFundStatus
  changeDueAmount: number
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
      incidentId: null,
      note: data.note,
      advancedByUserId: null,
      fundStatus: 'in_fund',
      changeDueAmount: 0,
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

  if (cat.linkType === 'purchase' && cat.id !== existingCategoryId) {
    throw new ValidationError('Chi mua sắm cần chọn món hàng', { categoryId: 'Chi mua sắm cần chọn món hàng' })
  }
  const incidentId = cat.linkType === 'incident' && data.kind === 'cash_out' ? (data.incidentId ?? null) : null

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
    if (!st || (st.facilityId !== null && st.facilityId !== data.facilityId)) {
      throw new ValidationError('Khách ngắn hạn không thuộc cơ sở đã chọn', {
        stayId: 'Khách ngắn hạn không thuộc cơ sở đã chọn',
      })
    }
    if (!roomId && st.roomId) roomId = st.roomId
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

  const fundStatus: CashFundStatus = data.kind === 'cash_in' ? data.fundStatus : 'in_fund'
  const changeDueAmount = data.kind === 'cash_in' ? data.changeDueAmount : 0
  if (data.kind === 'cash_in' && changeDueAmount >= data.amount) {
    throw new ValidationError('Tiền cần thối phải nhỏ hơn số tiền khách đưa', {
      changeDueAmount: 'Tiền cần thối phải nhỏ hơn số tiền khách đưa',
    })
  }

  return {
    kind: data.kind,
    amount: data.amount,
    occurredOn: data.occurredOn,
    facilityId: data.facilityId,
    roomId,
    stayId,
    categoryId: cat.id,
    incidentId,
    note: data.note,
    advancedByUserId,
    fundStatus,
    changeDueAmount,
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
    if (before.assetId) throw new ValidationError('Khoản chi mua hàng chỉ sửa hoặc xoá ở màn Mua hàng')

    if (before.kind === 'staff_advance' && before.reimbursedAt && data.kind !== 'staff_advance') {
      throw new ValidationError('Cần huỷ trạng thái đã hoàn trước khi đổi loại giao dịch')
    }
    if (before.kind === 'cash_in' && before.changeReturnedAt && data.kind !== 'cash_in') {
      throw new ValidationError('Cần huỷ trạng thái đã thối tiền trước khi đổi loại giao dịch')
    }
    if (before.changeReturnedAt && data.changeDueAmount !== before.changeDueAmount) {
      throw new ValidationError('Cần huỷ trạng thái đã thối tiền trước khi sửa số tiền thối')
    }

    const payload = await validateAndNormalizeTx(tx, ctx, data, before.categoryId)
    const clearCollected =
      payload.fundStatus === 'in_box' ? { collectedAt: null, collectedOn: null, collectedBy: null } : {}

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        ...payload,
        ...clearCollected,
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

export async function collectBoxCash(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(collectBoxCashSchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)
    if (before.kind !== 'cash_in' || before.fundStatus !== 'in_box') {
      throw new ValidationError('Khoản thu này không ở trạng thái đang trong hộp')
    }

    const collectedOn = data.collectedOn ?? todayVN()
    const now = new Date()
    const deductChange = data.deductChangeFromBox && before.changeDueAmount > 0 && !before.changeReturnedAt

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        fundStatus: 'in_fund',
        collectedAt: now,
        collectedOn,
        collectedBy: ctx.userId,
        ...(deductChange
          ? {
              changeReturnedAt: now,
              changeReturnedOn: collectedOn,
              changeReturnedBy: ctx.userId,
              changeReturnMethod: 'from_box' as const,
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: deductChange ? 'Nộp tiền từ hộp vào quỹ (đã trừ tiền thối)' : 'Nộp tiền từ hộp vào quỹ',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function returnCashChange(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(returnCashChangeSchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)
    if (before.kind !== 'cash_in' || before.changeDueAmount <= 0) {
      throw new ValidationError('Giao dịch này không có tiền cần thối cho khách')
    }
    if (before.changeReturnedAt) {
      throw new ValidationError('Khoản tiền thối này đã được xử lý trước đó')
    }
    if (data.method === 'from_box' && before.fundStatus !== 'in_box') {
      throw new ValidationError('Chỉ trừ trực tiếp từ hộp khi tiền đang trong hộp')
    }

    const returnedOn = data.returnedOn ?? todayVN()
    const now = new Date()
    let changeReturnStaffId: string | null = null
    let changeReturnAdvanceTxId: string | null = null
    let changeReturnCreditId: string | null = null

    if (data.method === 'staff_advance') {
      const targetUserId = data.staffUserId ?? ctx.userId
      const [staff] = await tx
        .select({ id: userProfiles.id, isActive: userProfiles.isActive })
        .from(userProfiles)
        .where(eq(userProfiles.id, targetUserId))
      if (!staff || !staff.isActive) {
        throw new ValidationError('Nhân viên thối tiền không hợp lệ', {
          staffUserId: 'Nhân viên thối tiền không hợp lệ',
        })
      }
      const [outCat] = await tx
        .select({ id: shortTermCashCategories.id })
        .from(shortTermCashCategories)
        .where(eq(shortTermCashCategories.direction, 'out'))
        .orderBy(desc(shortTermCashCategories.isActive), asc(shortTermCashCategories.sortOrder))
        .limit(1)
      if (!outCat) {
        throw new ValidationError('Chưa có danh mục chi tiền mặt để tạo khoản ứng')
      }

      const [advRow] = await tx
        .insert(shortTermCashTransactions)
        .values({
          kind: 'staff_advance',
          amount: before.changeDueAmount,
          occurredOn: returnedOn,
          facilityId: before.facilityId,
          roomId: before.roomId,
          stayId: before.stayId,
          categoryId: outCat.id,
          note: before.note ? `Thối tiền thừa: ${before.note}` : 'Thối tiền thừa cho khách',
          advancedByUserId: staff.id,
          recordedBy: ctx.userId,
        })
        .returning()

      changeReturnStaffId = staff.id
      changeReturnAdvanceTxId = advRow.id
    } else if (data.method === 'guest_credit') {
      let resolvedGuestName = data.guestName?.trim() || ''
      if (!resolvedGuestName && before.stayId) {
        const [g] = await tx
          .select({ fullName: shortTermGuests.fullName })
          .from(shortTermGuests)
          .where(eq(shortTermGuests.stayId, before.stayId))
          .orderBy(desc(shortTermGuests.isPrimary))
          .limit(1)
        resolvedGuestName = g?.fullName ?? ''
      }
      if (!resolvedGuestName) resolvedGuestName = 'Khách lẻ'

      const [creditRow] = await tx
        .insert(shortTermGuestCredits)
        .values({
          facilityId: before.facilityId ?? null,
          stayId: before.stayId,
          guestName: resolvedGuestName,
          guestContact: data.guestContact?.trim() ?? '',
          source: 'cash_change',
          sourceTransactionId: before.id,
          originalAmount: before.changeDueAmount,
          occurredOn: returnedOn,
          note: before.note ? `Tiền thối giữ lại: ${before.note}` : 'Tiền thối giữ lại cho khách dùng lần sau',
          recordedBy: ctx.userId,
        })
        .returning()

      changeReturnCreditId = creditRow.id
    }

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        ...(data.method === 'from_box'
          ? {
              fundStatus: 'in_fund' as const,
              collectedAt: now,
              collectedOn: returnedOn,
              collectedBy: ctx.userId,
            }
          : {}),
        changeReturnedAt: now,
        changeReturnedOn: returnedOn,
        changeReturnedBy: ctx.userId,
        changeReturnMethod: data.method,
        changeReturnStaffId,
        changeReturnAdvanceTxId,
        changeReturnCreditId,
        updatedAt: now,
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Xác nhận đã thối tiền thừa cho khách',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function undoReturnCashChange(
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
    if (before.kind !== 'cash_in' || !before.changeReturnedAt) {
      throw new ValidationError('Khoản tiền thối này chưa được đánh dấu đã thối')
    }

    if (before.changeReturnMethod === 'staff_advance' && before.changeReturnAdvanceTxId) {
      const [adv] = await tx
        .select()
        .from(shortTermCashTransactions)
        .where(eq(shortTermCashTransactions.id, before.changeReturnAdvanceTxId))
      if (adv) {
        if (adv.reimbursedAt) {
          throw new ValidationError('Khoản ứng tiền thối đã được hoàn — hãy huỷ hoàn tiền nhân viên trước')
        }
        await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, adv.id))
      }
    }

    if (before.changeReturnMethod === 'guest_credit' && before.changeReturnCreditId) {
      const [usage] = await tx
        .select({ id: shortTermGuestCreditUsages.id })
        .from(shortTermGuestCreditUsages)
        .where(eq(shortTermGuestCreditUsages.creditId, before.changeReturnCreditId))
        .limit(1)
      if (usage) {
        throw new ValidationError('Khách đã sử dụng/hoàn khoản tiền dư liên kết — hãy xoá lịch sử sử dụng trước')
      }
      await tx.delete(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, before.changeReturnCreditId))
    }

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        changeReturnedAt: null,
        changeReturnedOn: null,
        changeReturnedBy: null,
        changeReturnMethod: null,
        changeReturnStaffId: null,
        changeReturnAdvanceTxId: null,
        changeReturnCreditId: null,
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Huỷ trạng thái đã thối tiền khách',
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
    if (before.assetId) throw new ValidationError('Khoản chi mua hàng chỉ sửa hoặc xoá ở màn Mua hàng')
    assertCanDelete(ctx, 'short_term_cash', before.facilityId ?? undefined)

    if (before.changeReturnAdvanceTxId) {
      const [adv] = await tx
        .select()
        .from(shortTermCashTransactions)
        .where(eq(shortTermCashTransactions.id, before.changeReturnAdvanceTxId))
      if (adv) {
        if (adv.reimbursedAt) {
          throw new ValidationError('Khoản ứng tiền thối liên kết đã được hoàn — hãy huỷ hoàn trước khi xoá')
        }
        await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, adv.id))
      }
    }

    if (before.changeReturnCreditId) {
      const [usage] = await tx
        .select({ id: shortTermGuestCreditUsages.id })
        .from(shortTermGuestCreditUsages)
        .where(eq(shortTermGuestCreditUsages.creditId, before.changeReturnCreditId))
        .limit(1)
      if (usage) {
        throw new ValidationError(
          'Khách đã sử dụng/hoàn khoản tiền dư liên kết — hãy xoá lịch sử sử dụng trước khi xoá',
        )
      }
      await tx.delete(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, before.changeReturnCreditId))
    }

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
  assertCan(ctx, 'short_term_cash', data.facilityId ?? undefined)
  return db.transaction(async (tx) => {
    if (data.facilityId) {
      const [fac] = await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, data.facilityId))
      if (!fac) throw new NotFoundError()
    }

    if (data.stayId) {
      const [st] = await tx
        .select({ id: shortTermStays.id, facilityId: shortTermStays.facilityId })
        .from(shortTermStays)
        .where(eq(shortTermStays.id, data.stayId))
      if (!st || (data.facilityId && st.facilityId && st.facilityId !== data.facilityId)) {
        throw new ValidationError('Khách ngắn hạn không thuộc cơ sở đã chọn', {
          stayId: 'Khách ngắn hạn không thuộc cơ sở đã chọn',
        })
      }
    }

    const [row] = await tx
      .insert(shortTermGuestCredits)
      .values({
        facilityId: data.facilityId ?? null,
        stayId: data.stayId ?? null,
        guestName: data.guestName,
        guestContact: data.guestContact,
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
    const [before] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, creditId))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)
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
    const [credit] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, creditId))
    if (!credit) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', credit.facilityId ?? undefined)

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
        throw new ValidationError('Khách ngắn hạn không thuộc cơ sở đã chọn', {
          stayId: 'Khách ngắn hạn không thuộc cơ sở đã chọn',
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
    const [usage] = await tx.select().from(shortTermGuestCreditUsages).where(eq(shortTermGuestCreditUsages.id, usageId))
    if (!usage) throw new NotFoundError()

    const [credit] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, usage.creditId))
    if (!credit) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', credit.facilityId ?? undefined)
    assertCanDelete(ctx, 'short_term_cash', credit.facilityId ?? undefined)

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
    const [before] = await tx.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, creditId))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'short_term_cash', before.facilityId ?? undefined)
    assertCanDelete(ctx, 'short_term_cash', before.facilityId ?? undefined)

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
