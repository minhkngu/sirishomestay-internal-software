import type { CashTransactionKind, ReimbursementMethod } from './constants'

export type CashFundCalcRow = {
  kind: CashTransactionKind
  amount: number
  facilityId: string | null
  facilityCode: string | null
  facilityName: string | null
  advancedByUserId: string | null
  advancedByName: string | null
  reimbursedAt: Date | string | null
  reimbursementMethod: ReimbursementMethod | null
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
  periodCashIn: number
  periodCashOut: number
  periodTopup: number
  periodWithdraw: number
  periodStaffAdvance: number
  byFacility: FacilityCashSummary[]
}

/** Biến động tồn quỹ tiền mặt của một giao dịch. */
export function fundDeltaForTransaction(
  tx: Pick<CashFundCalcRow, 'kind' | 'amount' | 'reimbursedAt' | 'reimbursementMethod'>,
): number {
  switch (tx.kind) {
    case 'cash_in':
    case 'fund_topup':
      return tx.amount
    case 'cash_out':
    case 'fund_withdraw':
      return -tx.amount
    case 'staff_advance':
      return tx.reimbursedAt != null && tx.reimbursementMethod === 'cash_fund' ? -tx.amount : 0
  }
}

/** Tính tồn quỹ toàn thời gian, công nợ NV ứng, và tổng hợp theo kỳ + theo toà. */
export function computeCashFundSummary(
  allTxs: readonly CashFundCalcRow[],
  filteredTxs: readonly CashFundCalcRow[],
): CashFundSummary {
  let currentBalance = 0
  let pendingAdvanceTotal = 0
  let pendingAdvanceCount = 0
  const staffMap = new Map<string, PendingAdvanceByStaff>()

  for (const tx of allTxs) {
    currentBalance += fundDeltaForTransaction(tx)
    if (tx.kind === 'staff_advance' && tx.reimbursedAt == null) {
      pendingAdvanceTotal += tx.amount
      pendingAdvanceCount += 1
      const uid = tx.advancedByUserId ?? 'unknown'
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
    if (tx.kind === 'cash_in') periodCashIn += tx.amount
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
      if (tx.kind === 'cash_in') fac.cashIn += tx.amount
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
    periodCashIn,
    periodCashOut,
    periodTopup,
    periodWithdraw,
    periodStaffAdvance,
    byFacility: [...facMap.values()].sort((a, b) => a.facilityCode.localeCompare(b.facilityCode)),
  }
}
