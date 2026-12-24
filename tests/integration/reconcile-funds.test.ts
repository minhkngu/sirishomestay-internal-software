import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { expenses, facilities, financeCashEntries, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { addFinanceCashEntry } from '@/modules/cashbook'
import { approveRequest, createRequest, payRequest } from '@/modules/payments'
import '@/modules/registrations'
import { createCashCategory, createCashTransaction } from '@/modules/short-term'
import { reconcileFunds } from '../../scripts/reconcile/funds'
import { createTestDb } from '../helpers/db'

const period = { from: '2026-12-01', to: '2026-12-31' }

describe('đối soát đọc song song ba sổ quỹ', () => {
  let db: DB, boss: AccessContext, requestId: string

  beforeEach(async () => {
    db = await createTestDb()
    const [{ id: facilityId }] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    const userId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: userId, email: 'boss@test.invalid', fullName: 'Sếp', isAdmin: true })
    boss = {
      userId,
      email: 'boss@test.invalid',
      fullName: 'Sếp',
      permissions: new Set(),
      facilityIds: new Set([facilityId]),
      facilityCount: 1,
      isAdmin: true,
    }
    await addFinanceCashEntry(db, boss, { kind: 'topup', amount: 5_000_000, occurredOn: '2026-11-30' })
    const payee = { name: 'Thợ A', bankName: 'MB', bankAccount: '0123456789', bankAccountName: 'THO A' }
    const line = { type: 'manual_other', facilityId, title: 'Sửa cửa', amount: 900_000, payee }
    ;({ id: requestId } = await createRequest(db, boss, { lines: [line] }))
    await approveRequest(db, boss, { id: requestId, revision: 1 })
    await payRequest(db, boss, { id: requestId, revision: 1, paidOn: '2026-12-10', expenseMethod: 'cash' })
    await createCashTransaction(db, boss, { kind: 'fund_topup', amount: 1_000_000, occurredOn: '2026-12-02' })
    await createCashTransaction(db, boss, { kind: 'fund_withdraw', amount: 200_000, occurredOn: '2026-12-03' })
    const { id: categoryId } = await createCashCategory(db, boss, { direction: 'in', name: 'Thu khác' })
    await createCashTransaction(db, boss, {
      kind: 'cash_in',
      amount: 300_000,
      occurredOn: '2026-12-04',
      facilityId,
      categoryId,
      fundStatus: 'in_box',
    })
  })

  it('số đầu kỳ + biến động = cuối kỳ, khớp số dư các màn; tiền ở hộp và chuyển nội bộ liệt kê riêng', async () => {
    const report = await reconcileFunds(db, boss, period)
    expect(report.mismatches).toEqual([])
    expect(report.funds.finance).toEqual({ opening: 5_000_000, in: 0, out: 900_000, closing: 4_100_000 })
    expect(report.funds.operating).toEqual({ opening: 0, in: 1_000_000, out: 200_000, closing: 800_000 })
    expect(report.funds.contract).toMatchObject({ out: 900_000 })
    expect(report.separate.inBox.total).toBe(300_000)
    expect(report.separate.internalTransfers.rows.map((r) => r.amount).sort()).toEqual([1_000_000, 200_000].sort())
  })

  it('xoá khoản chi của phiếu đã trừ quỹ thì báo chênh lệch có số tiền, lý do, người xử lý', async () => {
    await db.delete(expenses).where(eq(expenses.paymentRequestId, requestId))
    const { mismatches } = await reconcileFunds(db, boss, period)
    expect(mismatches).toHaveLength(1)
    expect(mismatches[0]).toMatchObject({ amount: 900_000, date: '2026-12-10', handler: 'Kế toán' })
    expect(mismatches[0].reason).toContain('Thu chi')
  })

  it('dòng trừ quỹ ứng lương không còn khoản ứng thì báo chênh lệch', async () => {
    await db.insert(financeCashEntries).values({
      kind: 'advance',
      amount: 400_000,
      occurredOn: '2026-12-11',
      advanceId: crypto.randomUUID(),
      createdBy: boss.userId,
    })
    const { mismatches } = await reconcileFunds(db, boss, period)
    expect(mismatches.map((m) => m.amount)).toEqual([400_000])
  })
})
