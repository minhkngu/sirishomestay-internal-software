import { beforeEach, describe, expect, it } from 'vitest'
import { hrPayrollVersions, hrShifts, userProfiles, shortTermCashTransactions } from '@/db'
import { eq } from 'drizzle-orm'
import { reimburseStaffAdvance } from '@/modules/short-term/server/cash-fund/service'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import { saveEmploymentTerms } from '@/modules/hr-attendance'
import {
  finalizePayroll,
  getMyFinalizedPayroll,
  getPayrollMonth,
  recordBonus,
  recordSalaryAdvance,
  setSalaryAdvanceStatus,
} from '@/modules/hr-payroll'
import {
  getMyDisbursement,
  saveDisbursement,
  listDisbursements,
  listRetainedTotals,
} from '@/modules/hr-payroll/server/payroll/disbursement'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'payroll@test.invalid',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_payroll']),
  facilityIds: new Set(),
  isAdmin: false,
}
/** Lương chỉ trừ khoản đã chi: ghi rồi đánh dấu đã chi. */
async function recordPaidAdvance(db: DB, input: unknown) {
  const row = await recordSalaryAdvance(db, ctx, input)
  return setSalaryAdvanceStatus(db, ctx, { id: row.id, status: 'paid' })
}

describe('thực chi và thu hồi ứng', () => {
  let db: DB, employeeId: string
  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: ctx.userId, email: ctx.email, fullName: ctx.fullName })
    employeeId = (await saveEmployee(db, ctx, { fullName: 'An', group: 'customer_service', startDate: '2026-01-01' }))
      .id
  })
  it('khoản chi hộ không vào bảng lương, hoàn riêng ở quỹ tiền mặt', async () => {
    const linked = await saveEmployee(db, ctx, {
      fullName: 'Bình',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: ctx.userId,
    })
    const [expense] = await db
      .insert(shortTermCashTransactions)
      .values({
        kind: 'staff_advance',
        amount: 200000,
        occurredOn: '2026-11-05',
        advancedByUserId: ctx.userId,
        recordedBy: ctx.userId,
      })
      .returning()
    await recordBonus(db, ctx, { employeeId: linked.id, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    const payroll = await getPayrollMonth(db, ctx, '2026-11')
    if ('status' in payroll) throw new Error('Bảng lương cần tính trực tiếp')
    const mine = payroll.employees.find((item) => item.employeeId === linked.id)
    expect(mine?.lines.some((line) => line.kind === 'staff_reimbursement')).toBe(false)
    expect(mine?.payable).toBe(1000000)
    const disbursement = await saveDisbursement(db, ctx, {
      employeeId: linked.id,
      month: '2026-11',
      expectedPayrollAmount: 1000000,
      expectedUpdatedAt: null,
      paidAmount: 1000000,
      retainedAmount: 0,
    })
    expect(Number(disbursement.paidAmount)).toBe(1000000)
    let [row] = await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, expense.id))
    expect(row.payrollDisbursementId).toBeNull()
    expect(row.reimbursedAt).toBeNull()
    // Khoản chi hộ không cơ sở là khoản Chung: người hoàn cần phạm vi tất cả cơ sở.
    const cashCtx: AccessContext = { ...ctx, permissions: new Set(['short_term_cash']), allFacilities: true }
    await reimburseStaffAdvance(db, cashCtx, expense.id, { reimbursementMethod: 'external' })
    ;[row] = await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, expense.id))
    expect(row.reimbursedAt).not.toBeNull()
  })
  it('nhân viên chỉ thấy các lần thực trả của chính mình, không kèm ghi chú nội bộ', async () => {
    const linked = await saveEmployee(db, ctx, {
      fullName: 'Bình',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: ctx.userId,
    })
    await recordBonus(db, ctx, { employeeId: linked.id, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '500000', description: 'Thưởng' })
    const base = { month: '2026-11', expectedUpdatedAt: null }
    await saveDisbursement(db, ctx, {
      ...base,
      employeeId,
      expectedPayrollAmount: 500000,
      paidAmount: 500000,
      retainedAmount: 0,
    })
    const first = await saveDisbursement(db, ctx, {
      ...base,
      employeeId: linked.id,
      expectedPayrollAmount: 1000000,
      paidAmount: 400000,
      retainedAmount: 200000,
      note: 'ghi chú nội bộ',
    })
    await saveDisbursement(db, ctx, {
      month: '2026-11',
      employeeId: linked.id,
      expectedPayrollAmount: 1000000,
      expectedUpdatedAt: first.updatedAt.toISOString(),
      paidAmount: 700000,
      retainedAmount: 200000,
    })
    const self: AccessContext = { ...ctx, permissions: new Set() }
    const mine = await getMyDisbursement(db, self, '2026-11')
    expect(mine).toMatchObject({ payrollAmount: 1000000, paidAmount: 700000, retainedAmount: 200000 })
    expect(mine?.payments.map((payment) => payment.amount)).toEqual([400000, 300000])
    expect(JSON.stringify(mine)).not.toContain('ghi chú nội bộ')
    expect(await getMyDisbursement(db, self, '2026-12')).toBeNull()
  })
  it('chỉ thu hồi ứng một lần, giữ lịch sử chi và số lương tại thời điểm chi', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-11-01', amount: '300000' })
    const input = {
      employeeId,
      month: '2026-11',
      expectedPayrollAmount: 700000,
      expectedUpdatedAt: null,
      paidAmount: 500000,
      retainedAmount: 200000,
    }
    const first = await saveDisbursement(db, ctx, input)
    expect(first.recoveries.map((row) => row.amount)).toEqual([300000])
    // Đã trừ vào kỳ lương đã ghi thì không đưa về chờ chi được.
    await expect(
      setSalaryAdvanceStatus(db, ctx, { id: first.recoveries[0]!.advanceId, status: 'pending' }),
    ).rejects.toThrow('đã trừ vào kỳ lương')
    await expect(saveDisbursement(db, ctx, input)).rejects.toThrow('đã thay đổi')
    await recordBonus(db, ctx, { employeeId, day: '2026-12-01', amount: '1000000', description: 'Thưởng' })
    const december = await getPayrollMonth(db, ctx, '2026-12')
    if ('status' in december) throw new Error('Bảng lương cần tính trực tiếp')
    expect(december.employees[0].payable).toBe(1000000)
    expect(december.employees[0].advanceRecoveries).toHaveLength(0)
    await recordBonus(db, ctx, { employeeId, day: '2026-11-02', amount: '100000', description: 'Bổ sung' })
    await saveDisbursement(db, ctx, {
      ...input,
      expectedPayrollAmount: 800000,
      expectedUpdatedAt: first.updatedAt.toISOString(),
      paidAmount: 700000,
      retainedAmount: 0,
    })
    const records = await listDisbursements(db, ctx, '2026-11')
    expect(records[0].events).toHaveLength(2)
    expect(Number(records[0].payrollAmount)).toBe(700000)
    expect(records[0].payrollSnapshot.map((line) => line.description)).not.toContain('Bổ sung')
    const updated = await getPayrollMonth(db, ctx, '2026-11')
    if ('status' in updated) throw new Error('Bảng lương cần tính trực tiếp')
    expect(updated.employees[0].payable).toBe(800000)
    expect(updated.employees[0].lines.map((line) => line.description)).toContain('Bổ sung')
    await expect(recordSalaryAdvance(db, ctx, { employeeId, paidOn: '2026-11-02', amount: '1' })).rejects.toThrow(
      'đã ghi thực chi',
    )
  })
  it('ứng thu hồi một phần được chuyển đúng số dư sang tháng sau', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '200000', description: 'Thưởng' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-11-01', amount: '300000' })
    const first = await saveDisbursement(db, ctx, {
      employeeId,
      month: '2026-11',
      expectedPayrollAmount: 0,
      expectedUpdatedAt: null,
      paidAmount: 0,
      retainedAmount: 0,
    })
    expect(first.recoveries.map((item) => item.amount)).toEqual([200000])
    await recordBonus(db, ctx, { employeeId, day: '2026-12-01', amount: '500000', description: 'Thưởng' })
    const december = await getPayrollMonth(db, ctx, '2026-12')
    if ('status' in december) throw new Error('Bảng lương cần tính trực tiếp')
    expect(december.employees[0].advanceRecoveries.map((item) => item.amount)).toEqual([100000])
    expect(december.employees[0].payable).toBe(400000)
    await saveDisbursement(db, ctx, {
      employeeId,
      month: '2026-12',
      expectedPayrollAmount: 400000,
      expectedUpdatedAt: null,
      paidAmount: 400000,
      retainedAmount: 0,
    })
    await recordBonus(db, ctx, { employeeId, day: '2027-01-01', amount: '600000', description: 'Thưởng' })
    const january = await getPayrollMonth(db, ctx, '2027-01')
    if ('status' in january) throw new Error('Bảng lương cần tính trực tiếp')
    expect(january.employees[0].advanceRecoveries).toHaveLength(0)
    expect(january.employees[0].payable).toBe(600000)
  })
  it('ghi nhận chi vượt để đối soát và từ chối khi không có quyền', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    const input = {
      employeeId,
      month: '2026-11',
      expectedPayrollAmount: 1000000,
      expectedUpdatedAt: null,
      paidAmount: 900000,
      retainedAmount: 200000,
    }
    await expect(saveDisbursement(db, ctx, input)).resolves.toBeTruthy()
    await expect(
      saveDisbursement(db, { ...ctx, permissions: new Set() }, { ...input, paidAmount: 0 }),
    ).rejects.toThrow()
  })
  it('hai yêu cầu ghi cùng kỳ không tạo hai lần thu hồi ứng', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-11-01', amount: '300000' })
    const input = {
      employeeId,
      month: '2026-11',
      expectedPayrollAmount: 700000,
      expectedUpdatedAt: null,
      paidAmount: 700000,
      retainedAmount: 0,
    }
    const results = await Promise.allSettled([saveDisbursement(db, ctx, input), saveDisbursement(db, ctx, input)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const records = await listDisbursements(db, ctx, '2026-11')
    expect(records).toHaveLength(1)
    expect(records[0].recoveries.map((item) => item.amount)).toEqual([300000])
  })
  it('hai người sửa cùng bản thực chi không ghi đè lẫn nhau', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    const input = {
      employeeId,
      month: '2026-11',
      expectedPayrollAmount: 1000000,
      expectedUpdatedAt: null,
      paidAmount: 0,
      retainedAmount: 0,
    }
    const first = await saveDisbursement(db, ctx, input)
    const edit = { ...input, expectedUpdatedAt: first.updatedAt.toISOString() }
    const results = await Promise.allSettled([
      saveDisbursement(db, ctx, { ...edit, paidAmount: 300000 }),
      saveDisbursement(db, ctx, { ...edit, paidAmount: 400000 }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect((await listDisbursements(db, ctx, '2026-11'))[0].events).toHaveLength(2)
  })
  it('vẫn ghi nhận tiền đã chi khi bảng lương còn thiếu chấm công', async () => {
    await db.insert(hrShifts).values({
      employeeId,
      startsAt: new Date('2026-11-01T08:00:00+07:00'),
      endsAt: new Date('2026-11-01T17:00:00+07:00'),
    })
    const payroll = await getPayrollMonth(db, ctx, '2026-11')
    if ('status' in payroll) throw new Error('Bảng lương cần tính trực tiếp')
    expect(payroll.employees[0].missing.length).toBeGreaterThan(0)
    await expect(
      saveDisbursement(db, ctx, {
        employeeId,
        month: '2026-11',
        expectedPayrollAmount: 0,
        expectedUpdatedAt: null,
        paidAmount: 100000,
        retainedAmount: 0,
      }),
    ).resolves.toBeTruthy()
  })
  it('cho ghi bổ sung tháng cũ khi không phát sinh phân bổ ứng', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '200000', description: 'Tháng 11' })
    await recordBonus(db, ctx, { employeeId, day: '2026-12-01', amount: '300000', description: 'Tháng 12' })
    await saveDisbursement(db, ctx, {
      employeeId,
      month: '2026-12',
      expectedPayrollAmount: 300000,
      expectedUpdatedAt: null,
      paidAmount: 300000,
      retainedAmount: 0,
    })
    await expect(
      saveDisbursement(db, ctx, {
        employeeId,
        month: '2026-11',
        expectedPayrollAmount: 200000,
        expectedUpdatedAt: null,
        paidAmount: 200000,
        retainedAmount: 0,
      }),
    ).resolves.toBeTruthy()
  })
  it('nhân viên xem được lương đang tính của mình mà không thấy lương người khác', async () => {
    const userId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: userId, email: 'staff@test.invalid', fullName: 'Bình' })
    const own = await saveEmployee(db, ctx, {
      fullName: 'Bình',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: userId,
    })
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '999999', description: 'Thông tin người khác' })
    await recordBonus(db, ctx, {
      employeeId: own.id,
      day: '2026-11-01',
      amount: '123456',
      description: 'Khoản của tôi',
    })
    const result = await getMyFinalizedPayroll(db, { ...ctx, userId, permissions: new Set() }, '2026-11')
    expect(result?.payable).toBe(123456)
    expect(JSON.stringify(result)).not.toContain('Thông tin người khác')
  })
  it('lưu BHXH trong hồ sơ và trừ vào lương đang tính', async () => {
    await saveEmploymentTerms(db, ctx, {
      employeeId,
      effectiveDate: '2026-01-01',
      hourlyRate: '40000',
      socialInsurance: '250000',
    })
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    const payroll = await getPayrollMonth(db, ctx, '2026-11')
    if ('status' in payroll) throw new Error('Bảng lương cần tính trực tiếp')
    expect(payroll.employees[0].payable).toBe(750000)
    expect(payroll.employees[0].lines).toContainEqual(
      expect.objectContaining({ kind: 'social_insurance', amount: -250000 }),
    )
  })
  it('không thu hồi hai lần khi ghi thực chi cho kỳ đã chốt theo cơ chế cũ', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-11-01', amount: '300000' })
    await finalizePayroll(db, ctx, '2026-11')
    await saveDisbursement(db, ctx, {
      employeeId,
      month: '2026-11',
      expectedPayrollAmount: 700000,
      expectedUpdatedAt: null,
      paidAmount: 700000,
      retainedAmount: 0,
    })
    await recordBonus(db, ctx, { employeeId, day: '2026-12-01', amount: '1000000', description: 'Thưởng' })
    const next = await getPayrollMonth(db, ctx, '2026-12')
    if ('status' in next) throw new Error('Bảng lương cần tính trực tiếp')
    expect(next.employees[0].payable).toBe(1000000)
    expect(next.employees[0].advanceRecoveries).toHaveLength(0)
  })
  it('vẫn ghi nhận ứng thực chi của người không có trong bản chụp kỳ cũ', async () => {
    await recordBonus(db, ctx, { employeeId, day: '2026-11-01', amount: '1000000', description: 'Thưởng' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-11-01', amount: '300000' })
    await db.insert(hrPayrollVersions).values({
      month: '2026-11',
      version: 1,
      status: 'finalized',
      finalizedBy: ctx.userId,
      snapshot: { employees: [] },
    })
    await saveDisbursement(db, ctx, {
      employeeId,
      month: '2026-11',
      expectedPayrollAmount: 700000,
      expectedUpdatedAt: null,
      paidAmount: 700000,
      retainedAmount: 0,
    })
    await recordBonus(db, ctx, { employeeId, day: '2026-12-01', amount: '1000000', description: 'Thưởng' })
    const next = await getPayrollMonth(db, ctx, '2026-12')
    if ('status' in next) throw new Error('Bảng lương cần tính trực tiếp')
    expect(next.employees[0].payable).toBe(1000000)
    expect(next.employees[0].advanceRecoveries).toHaveLength(0)
  })
  it('cộng tiền đang giữ của một người qua các tháng', async () => {
    expect(await listRetainedTotals(db, ctx)).toEqual([])
    for (const [month, retainedAmount] of [
      ['2026-11', 200000],
      ['2026-12', 300000],
    ] as const) {
      await recordBonus(db, ctx, { employeeId, day: `${month}-01`, amount: '1000000', description: 'Thưởng' })
      await saveDisbursement(db, ctx, {
        employeeId,
        month,
        expectedPayrollAmount: 1000000,
        expectedUpdatedAt: null,
        paidAmount: 0,
        retainedAmount,
      })
    }
    expect(await listRetainedTotals(db, ctx)).toEqual([
      {
        employeeId,
        fullName: 'An',
        total: 500000,
        months: [
          { month: '2026-12', amount: 300000 },
          { month: '2026-11', amount: 200000 },
        ],
      },
    ])
    await expect(listRetainedTotals(db, { ...ctx, permissions: new Set(['hr']) })).rejects.toThrow()
  })
})
