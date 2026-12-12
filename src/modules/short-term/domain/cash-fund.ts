import type { CashFundStatus, CashTransactionKind, ChangeReturnMethod, ReimbursementMethod } from './constants'
import { staffRef } from './staff-ref'

export type CashFundCalcRow = {
  kind: CashTransactionKind
  amount: number
  facilityId: string | null
  facilityCode: string | null
  facilityName: string | null
  advancedByUserId: string | null
  advancedByEmployeeId?: string | null
  advancedByName: string | null
  reimbursedAt: Date | string | null
  reimbursementMethod: ReimbursementMethod | null
  fundStatus?: CashFundStatus
  changeDueAmount?: number
  changeReturnedAt?: Date | string | null
  changeReturnMethod?: ChangeReturnMethod | null
}

export type PendingAdvanceByStaff = {
  userId: string
  fullName: string
  amount: number
  count: number
}

export type FacilityCashSummary = {
  facilityId: string
  facilityCode: string
  facilityName: string
  cashIn: number
  cashOut: number
  staffAdvance: number
  netCash: number
}

export type CashFundSummary = {
  currentBalance: number
  pendingAdvanceTotal: number
  pendingAdvanceCount: number
  pendingByStaff: PendingAdvanceByStaff[]
  inBoxTotal: number
  inBoxCount: number
  pendingChangeTotal: number
  pendingChangeCount: number
  periodCashIn: number
  periodCashOut: number
  periodTopup: number
  periodWithdraw: number
  periodStaffAdvance: number
  byFacility: FacilityCashSummary[]
}

/** Biến động tồn quỹ tiền mặt của một giao dịch. */
export function fundDeltaForTransaction(
  tx: Pick<
    CashFundCalcRow,
    | 'kind'
    | 'amount'
    | 'reimbursedAt'
    | 'reimbursementMethod'
    | 'fundStatus'
    | 'changeDueAmount'
    | 'changeReturnedAt'
    | 'changeReturnMethod'
  >,
): number {
  switch (tx.kind) {
    case 'cash_in': {
      const inPart = tx.fundStatus === 'in_box' ? 0 : tx.amount
      const changePart =
        tx.changeReturnedAt != null && (tx.changeReturnMethod === 'cash_fund' || tx.changeReturnMethod === 'from_box')
          ? -(tx.changeDueAmount ?? 0)
          : 0
      return inPart + changePart
    }
    case 'fund_topup':
      return tx.amount
    case 'cash_out':
    case 'fund_withdraw':
      return -tx.amount
    case 'staff_advance':
      return tx.reimbursedAt != null && tx.reimbursementMethod === 'cash_fund' ? -tx.amount : 0
  }
}

/**
 * Sổ giao dịch gộp khoản nhân viên ứng tiền thối vào dòng thu đã sinh ra nó.
 * Chỉ gộp khi cả hai cùng có trong danh sách (khác tháng hoặc bị lọc mất một bên thì để nguyên).
 */
export function mergeChangeAdvances<T extends { id: string; changeReturnAdvanceTxId: string | null }>(
  rows: readonly T[],
): { rows: T[]; merged: Map<string, T> } {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const merged = new Map<string, T>()
  for (const row of rows) {
    const advance = row.changeReturnAdvanceTxId ? byId.get(row.changeReturnAdvanceTxId) : undefined
    if (advance) merged.set(row.id, advance)
  }
  const hidden = new Set([...merged.values()].map((row) => row.id))
  return { rows: rows.filter((row) => !hidden.has(row.id)), merged }
}

function collectedCashInAmount(tx: CashFundCalcRow): number {
  if (tx.kind !== 'cash_in' || tx.fundStatus === 'in_box') return 0
  const changeDeducted =
    tx.changeReturnedAt != null && (tx.changeReturnMethod === 'cash_fund' || tx.changeReturnMethod === 'from_box')
      ? (tx.changeDueAmount ?? 0)
      : 0
  return tx.amount - changeDeducted
}

/** Tính tồn quỹ toàn thời gian, tiền hộp, tiền thối, công nợ NV ứng, và tổng hợp theo kỳ + theo toà. */
export function computeCashFundSummary(
  allTxs: readonly CashFundCalcRow[],
  filteredTxs: readonly CashFundCalcRow[],
): CashFundSummary {
  let currentBalance = 0
  let pendingAdvanceTotal = 0
  let pendingAdvanceCount = 0
  let inBoxTotal = 0
  let inBoxCount = 0
  let pendingChangeTotal = 0
  let pendingChangeCount = 0
  const staffMap = new Map<string, PendingAdvanceByStaff>()

  for (const tx of allTxs) {
    currentBalance += fundDeltaForTransaction(tx)
    if (tx.kind === 'cash_in') {
      if (tx.fundStatus === 'in_box') {
        inBoxTotal += tx.amount
        inBoxCount += 1
      }
      if ((tx.changeDueAmount ?? 0) > 0 && tx.changeReturnedAt == null) {
        pendingChangeTotal += tx.changeDueAmount ?? 0
        pendingChangeCount += 1
      }
    }
    if (tx.kind === 'staff_advance' && tx.reimbursedAt == null) {
      pendingAdvanceTotal += tx.amount
      pendingAdvanceCount += 1
      const uid = staffRef(tx.advancedByUserId, tx.advancedByEmployeeId) || 'unknown'
      const cur = staffMap.get(uid)
      if (cur) {
        cur.amount += tx.amount
        cur.count += 1
      } else {
        staffMap.set(uid, {
          userId: uid,
          fullName: tx.advancedByName ?? 'Nhân viên',
          amount: tx.amount,
          count: 1,
        })
      }
    }
  }

  let periodCashIn = 0
  let periodCashOut = 0
  let periodTopup = 0
  let periodWithdraw = 0
  let periodStaffAdvance = 0
  const facMap = new Map<string, FacilityCashSummary>()

  for (const tx of filteredTxs) {
    if (tx.kind === 'cash_in') periodCashIn += collectedCashInAmount(tx)
    else if (tx.kind === 'cash_out') periodCashOut += tx.amount
    else if (tx.kind === 'fund_topup') periodTopup += tx.amount
    else if (tx.kind === 'fund_withdraw') periodWithdraw += tx.amount
    else if (tx.kind === 'staff_advance') {
      periodStaffAdvance += tx.amount
      if (tx.reimbursedAt != null && tx.reimbursementMethod === 'cash_fund') {
        periodCashOut += tx.amount
      }
    }

    if (tx.facilityId) {
      let fac = facMap.get(tx.facilityId)
      if (!fac) {
        fac = {
          facilityId: tx.facilityId,
          facilityCode: tx.facilityCode ?? '',
          facilityName: tx.facilityName ?? '',
          cashIn: 0,
          cashOut: 0,
          staffAdvance: 0,
          netCash: 0,
        }
        facMap.set(tx.facilityId, fac)
      }
      if (tx.kind === 'cash_in') fac.cashIn += collectedCashInAmount(tx)
      else if (tx.kind === 'cash_out') fac.cashOut += tx.amount
      else if (tx.kind === 'staff_advance') {
        fac.staffAdvance += tx.amount
        if (tx.reimbursedAt != null && tx.reimbursementMethod === 'cash_fund') {
          fac.cashOut += tx.amount
        }
      }
      fac.netCash = fac.cashIn - fac.cashOut
    }
  }

  return {
    currentBalance,
    pendingAdvanceTotal,
    pendingAdvanceCount,
    pendingByStaff: [...staffMap.values()].sort((a, b) => b.amount - a.amount),
    inBoxTotal,
    inBoxCount,
    pendingChangeTotal,
    pendingChangeCount,
    periodCashIn,
    periodCashOut,
    periodTopup,
    periodWithdraw,
    periodStaffAdvance,
    byFacility: [...facMap.values()].sort((a, b) => a.facilityCode.localeCompare(b.facilityCode)),
  }
}

/** Số dư còn lại của một khoản tiền dư khách gửi. */
export function computeGuestCreditRemaining(originalAmount: number, usages: readonly { amount: number }[]): number {
  let used = 0
  for (const u of usages) used += u.amount
  return Math.max(0, originalAmount - used)
}

/** Tổng số tiền dư của khách đang còn hiệu lực. */
export function computeGuestCreditTotals(credits: readonly { remainingAmount: number }[]): {
  activeCreditTotal: number
  activeCreditCount: number
} {
  let activeCreditTotal = 0
  let activeCreditCount = 0
  for (const c of credits) {
    if (c.remainingAmount > 0) {
      activeCreditTotal += c.remainingAmount
      activeCreditCount += 1
    }
  }
  return { activeCreditTotal, activeCreditCount }
}
