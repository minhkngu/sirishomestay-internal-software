import { describe, expect, it } from 'vitest'
import {
  computeCashFundSummary,
  computeGuestCreditRemaining,
  computeGuestCreditTotals,
  fundDeltaForTransaction,
  mergeChangeAdvances,
  type CashFundCalcRow,
} from '@/modules/short-term/domain/cash-fund'

const baseRow = (overrides: Partial<CashFundCalcRow>): CashFundCalcRow => ({
  kind: 'cash_in',
  amount: 0,
  facilityId: 'f1',
  facilityCode: 'S1',
  facilityName: 'Siris 1',
  advancedByUserId: null,
  advancedByName: null,
  reimbursedAt: null,
  reimbursementMethod: null,
  ...overrides,
})

describe('fundDeltaForTransaction', () => {
  it('tính đúng biến động quỹ cho 5 loại giao dịch', () => {
    expect(fundDeltaForTransaction(baseRow({ kind: 'cash_in', amount: 500_000 }))).toBe(500_000)
    expect(fundDeltaForTransaction(baseRow({ kind: 'fund_topup', amount: 2_000_000 }))).toBe(2_000_000)
    expect(fundDeltaForTransaction(baseRow({ kind: 'cash_out', amount: 150_000 }))).toBe(-150_000)
    expect(fundDeltaForTransaction(baseRow({ kind: 'fund_withdraw', amount: 1_000_000 }))).toBe(-1_000_000)
    // Nhân viên ứng: chưa hoàn -> 0
    expect(fundDeltaForTransaction(baseRow({ kind: 'staff_advance', amount: 300_000 }))).toBe(0)
    // Hoàn ngoài quỹ / chuyển khoản -> 0
    expect(
      fundDeltaForTransaction(
        baseRow({
          kind: 'staff_advance',
          amount: 300_000,
          reimbursedAt: '2026-11-28T10:00:00Z',
          reimbursementMethod: 'external',
        }),
      ),
    ).toBe(0)
    // Hoàn từ quỹ tiền mặt -> trừ quỹ
    expect(
      fundDeltaForTransaction(
        baseRow({
          kind: 'staff_advance',
          amount: 300_000,
          reimbursedAt: '2026-11-28T10:00:00Z',
          reimbursementMethod: 'cash_fund',
        }),
      ),
    ).toBe(-300_000)
  })

  it('tính đúng tiền đang trong hộp (in_box) và tiền thối khách', () => {
    // Trong hộp, chưa nộp quỹ, chưa thối -> 0
    expect(
      fundDeltaForTransaction(
        baseRow({ kind: 'cash_in', amount: 500_000, fundStatus: 'in_box', changeDueAmount: 100_000 }),
      ),
    ).toBe(0)
    // Trong hộp, đã thối từ quỹ trước khi nộp hộp -> -100k
    expect(
      fundDeltaForTransaction(
        baseRow({
          kind: 'cash_in',
          amount: 500_000,
          fundStatus: 'in_box',
          changeDueAmount: 100_000,
          changeReturnedAt: '2026-11-28T10:00:00Z',
          changeReturnMethod: 'cash_fund',
        }),
      ),
    ).toBe(-100_000)
    // Đã nộp quỹ và trừ thẳng tiền thối từ hộp -> +400k
    expect(
      fundDeltaForTransaction(
        baseRow({
          kind: 'cash_in',
          amount: 500_000,
          fundStatus: 'in_fund',
          changeDueAmount: 100_000,
          changeReturnedAt: '2026-11-28T10:00:00Z',
          changeReturnMethod: 'from_box',
        }),
      ),
    ).toBe(400_000)
    // Đã nộp quỹ, tiền thối do NV ứng -> +500k (khoản ứng xử lý riêng ở dòng staff_advance)
    expect(
      fundDeltaForTransaction(
        baseRow({
          kind: 'cash_in',
          amount: 500_000,
          fundStatus: 'in_fund',
          changeDueAmount: 100_000,
          changeReturnedAt: '2026-11-28T10:00:00Z',
          changeReturnMethod: 'staff_advance',
        }),
      ),
    ).toBe(500_000)
  })
})

describe('computeCashFundSummary', () => {
  it('tổng hợp tồn quỹ, công nợ NV ứng và số liệu theo toà', () => {
    const all: CashFundCalcRow[] = [
      baseRow({ kind: 'fund_topup', amount: 5_000_000, facilityId: null, facilityCode: null, facilityName: null }),
      baseRow({ kind: 'cash_in', amount: 1_200_000, facilityId: 'f1', facilityCode: 'S1', facilityName: 'Toà 1' }),
      baseRow({ kind: 'cash_out', amount: 200_000, facilityId: 'f1', facilityCode: 'S1', facilityName: 'Toà 1' }),
      baseRow({
        kind: 'staff_advance',
        amount: 400_000,
        facilityId: 'f2',
        facilityCode: 'S2',
        facilityName: 'Toà 2',
        advancedByUserId: 'u1',
        advancedByName: 'Lan',
      }),
      baseRow({
        kind: 'staff_advance',
        amount: 250_000,
        facilityId: 'f2',
        facilityCode: 'S2',
        facilityName: 'Toà 2',
        advancedByUserId: 'u1',
        advancedByName: 'Lan',
        reimbursedAt: '2026-11-28T09:00:00Z',
        reimbursementMethod: 'external',
      }),
      baseRow({
        kind: 'staff_advance',
        amount: 300_000,
        facilityId: 'f1',
        facilityCode: 'S1',
        facilityName: 'Toà 1',
        advancedByUserId: 'u2',
        advancedByName: 'Minh',
        reimbursedAt: '2026-11-28T09:00:00Z',
        reimbursementMethod: 'cash_fund',
      }),
      baseRow({ kind: 'fund_withdraw', amount: 1_000_000, facilityId: null, facilityCode: null, facilityName: null }),
    ]

    const summary = computeCashFundSummary(all, all.slice(1))

    // 5M + 1.2M - 0.2M - 0.3M (cash_fund reimburse) - 1M = 4.7M
    expect(summary.currentBalance).toBe(4_700_000)
    expect(summary.pendingAdvanceTotal).toBe(400_000)
    expect(summary.pendingAdvanceCount).toBe(1)
    expect(summary.pendingByStaff).toEqual([{ userId: 'u1', fullName: 'Lan', amount: 400_000, count: 1 }])

    expect(summary.periodCashIn).toBe(1_200_000)
    expect(summary.periodCashOut).toBe(500_000) // 200k + 300k hoàn từ quỹ
    expect(summary.periodWithdraw).toBe(1_000_000)
    expect(summary.periodStaffAdvance).toBe(950_000)

    expect(summary.byFacility).toEqual([
      {
        facilityId: 'f1',
        facilityCode: 'S1',
        facilityName: 'Toà 1',
        cashIn: 1_200_000,
        cashOut: 500_000,
        staffAdvance: 300_000,
        netCash: 700_000,
      },
      {
        facilityId: 'f2',
        facilityCode: 'S2',
        facilityName: 'Toà 2',
        cashIn: 0,
        cashOut: 0,
        staffAdvance: 650_000,
        netCash: 0,
      },
    ])
  })

  it('tổng hợp đúng tiền đang trong hộp và tiền thối chờ trả', () => {
    const txs: CashFundCalcRow[] = [
      baseRow({
        kind: 'cash_in',
        amount: 500_000,
        fundStatus: 'in_box',
        changeDueAmount: 100_000,
      }),
      baseRow({
        kind: 'cash_in',
        amount: 300_000,
        fundStatus: 'in_fund',
        changeDueAmount: 50_000,
      }),
    ]
    const s = computeCashFundSummary(txs, txs)
    expect(s.currentBalance).toBe(300_000)
    expect(s.inBoxTotal).toBe(500_000)
    expect(s.inBoxCount).toBe(1)
    expect(s.pendingChangeTotal).toBe(150_000)
    expect(s.pendingChangeCount).toBe(2)
  })

  it('giữ lại tiền thối cho khách dùng lần sau không trừ quỹ tiền mặt và tính đúng số dư tiền dư', () => {
    expect(
      fundDeltaForTransaction(
        baseRow({
          kind: 'cash_in',
          amount: 500_000,
          fundStatus: 'in_fund',
          changeDueAmount: 100_000,
          changeReturnedAt: '2026-11-28T10:00:00Z',
          changeReturnMethod: 'guest_credit',
        }),
      ),
    ).toBe(500_000)

    expect(computeGuestCreditRemaining(300_000, [{ amount: 120_000 }, { amount: 80_000 }])).toBe(100_000)
    expect(
      computeGuestCreditTotals([{ remainingAmount: 100_000 }, { remainingAmount: 0 }, { remainingAmount: 250_000 }]),
    ).toEqual({ activeCreditTotal: 350_000, activeCreditCount: 2 })
  })
})

describe('gộp khoản ứng tiền thối vào dòng thu', () => {
  const income = { id: 'thu', changeReturnAdvanceTxId: 'ung' }
  const advance = { id: 'ung', changeReturnAdvanceTxId: null }

  it('ẩn khoản ứng khi có cả dòng thu', () => {
    const { rows, merged } = mergeChangeAdvances([advance, income])
    expect(rows).toEqual([income])
    expect(merged.get('thu')).toBe(advance)
  })

  it('để nguyên khoản ứng khi dòng thu không có trong danh sách', () => {
    expect(mergeChangeAdvances([advance]).rows).toEqual([advance])
    expect(mergeChangeAdvances([income]).rows).toEqual([income])
  })
})
