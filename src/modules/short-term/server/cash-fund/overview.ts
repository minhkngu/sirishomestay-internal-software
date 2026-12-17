import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm'
import {
  facilities,
  rooms,
  shortTermCashCategories,
  shortTermCashTransactions,
  shortTermGuests,
  userProfiles,
  hrEmployees,
} from '@/db'
import type { DB } from '@/db/client'
import { assertCanView, facilityScope, NotFoundError, type AccessContext } from '@/domain/access'
import { computeCashFundSummary, type CashFundCalcRow, type CashFundSummary } from '../../domain/cash-fund'
import type {
  CashCategoryDirection,
  CashFundStatus,
  CashTransactionKind,
  ChangeReturnMethod,
  ReimbursementMethod,
} from '../../domain/constants'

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
  /** Khoản chi mua hàng: id tài sản cũ hoặc id lô mua hàng. */
  assetId: string | null
  purchaseId: string | null
  /** Chi sửa chữa: id sự cố. */
  incidentId: string | null
  advancedByUserId: string | null
  advancedByEmployeeId: string | null
  advancedByName: string | null
  payrollDisbursementId?: string | null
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

export type CashFundOverview = {
  summary: CashFundSummary
  transactions: CashTransactionItem[]
  advances: CashTransactionItem[]
  pendingBoxOrChange: CashTransactionItem[]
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
      purchaseId: shortTermCashTransactions.purchaseId,
      incidentId: shortTermCashTransactions.incidentId,
      advancedByUserId: shortTermCashTransactions.advancedByUserId,
      advancedByEmployeeId: shortTermCashTransactions.advancedByEmployeeId,
      payrollDisbursementId: shortTermCashTransactions.payrollDisbursementId,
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
      changeReturnStaffEmployeeId: shortTermCashTransactions.changeReturnStaffEmployeeId,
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
  const employeeIds = [
    ...new Set(rows.flatMap((r) => [r.advancedByEmployeeId, r.changeReturnStaffEmployeeId]).filter((x) => x !== null)),
  ]
  const employees = employeeIds.length
    ? await db
        .select({ id: hrEmployees.id, fullName: hrEmployees.fullName })
        .from(hrEmployees)
        .where(inArray(hrEmployees.id, employeeIds))
    : []
  const employeeNameMap = new Map(employees.map((e) => [e.id, e.fullName]))
  const staffName = (userId: string | null, employeeId: string | null) =>
    (userId ? userNameMap.get(userId) : employeeId ? employeeNameMap.get(employeeId) : null) ?? null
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
    purchaseId: r.purchaseId,
    incidentId: r.incidentId,
    advancedByUserId: r.advancedByUserId,
    advancedByEmployeeId: r.advancedByEmployeeId,
    advancedByName: staffName(r.advancedByUserId, r.advancedByEmployeeId),
    payrollDisbursementId: r.payrollDisbursementId,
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
    changeReturnStaffName: staffName(r.changeReturnStaffId, r.changeReturnStaffEmployeeId),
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
    advancedByEmployeeId: t.advancedByEmployeeId,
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
