import { beforeEach, describe, expect, it } from 'vitest'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import {
  finalizePayroll,
  getPayrollMonth,
  recordAllowance,
  recordBonus,
  recordSalaryAdvance,
  setSalaryAdvanceStatus,
  recordViolation,
  reopenPayroll,
  saveViolationRule,
} from '@/modules/hr-payroll'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'hr@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_schedule', 'hr_attendance', 'hr_payroll', 'settings']),
  facilityIds: new Set(),
  isAdmin: true,
}
/** Lương chỉ trừ khoản đã chi: ghi rồi đánh dấu đã chi. */
async function recordPaidAdvance(db: DB, input: unknown) {
  const row = await recordSalaryAdvance(db, ctx, input)
  return setSalaryAdvanceStatus(db, ctx, { id: row.id, status: 'paid' })
}

describe('chốt bảng lương', () => {
  let db: DB, employeeId: string
  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: ctx.userId, email: ctx.email, fullName: ctx.fullName })
    employeeId = (await saveEmployee(db, ctx, { fullName: 'An', group: 'customer_service', startDate: '2026-01-01' }))
      .id
  })
  it('không chốt kỳ khi chưa có hồ sơ nhân viên', async () => {
    const emptyDb = await createTestDb()
    await emptyDb.insert(userProfiles).values({ id: ctx.userId, email: ctx.email, fullName: ctx.fullName })
    await expect(finalizePayroll(emptyDb, ctx, '2026-12')).rejects.toThrow('Chưa có nhân viên')
  })
  it('thưởng ghi tay phải là số dương có lý do và cộng vào lương', async () => {
    const input = { employeeId, day: '2026-12-01', amount: '200000', description: 'Thưởng' }
    await expect(recordBonus(db, ctx, { ...input, amount: '0' })).rejects.toThrow()
    await expect(recordBonus(db, ctx, { ...input, description: '' })).rejects.toThrow()
    await recordBonus(db, ctx, input)
    const draft = await getPayrollMonth(db, ctx, '2026-12')
    if (!('status' in draft)) expect(draft.employees[0].payable).toBe(200000)
  })
  it('giữ snapshot vi phạm và thu hồi ứng theo thứ tự, mở lại rồi chốt phiên bản mới', async () => {
    const rule = await saveViolationRule(db, ctx, { name: 'Vi phạm', amount: '50000' })
    await recordViolation(db, ctx, { employeeId, day: '2026-12-01', ruleId: rule.id })
    await saveViolationRule(db, ctx, { id: rule.id, name: 'Vi phạm', amount: '75000' })
    await recordAllowance(db, ctx, { employeeId, day: '2026-12-01', amount: '450000', description: 'Phụ cấp' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-12-01', amount: '300000' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-12-02', amount: '250000' })
    const first = await finalizePayroll(db, ctx, '2026-12')
    expect(first.snapshot.employees[0].gross).toBe(400000)
    expect(first.snapshot.employees[0].advanceRecoveries.map((r) => r.amount)).toEqual([300000, 100000])
    await expect(finalizePayroll(db, ctx, '2026-12')).rejects.toThrow()
    await reopenPayroll(db, ctx, { month: '2026-12', reason: 'Điều chỉnh' })
    const draft = await getPayrollMonth(db, ctx, '2026-12')
    expect('status' in draft).toBe(false)
    if (!('status' in draft))
      expect(draft.employees[0].advanceRecoveries.map((r) => r.amount)).toEqual([300000, 100000])
    expect((await finalizePayroll(db, ctx, '2026-12')).version).toBe(2)
  })
  it('kỳ nháp cũ không trừ khoản ứng đã thu hồi ở kỳ chốt sau đó', async () => {
    await recordAllowance(db, ctx, { employeeId, day: '2026-11-01', amount: '100000', description: 'Phụ cấp tháng 11' })
    await recordAllowance(db, ctx, { employeeId, day: '2026-12-01', amount: '200000', description: 'Phụ cấp tháng 12' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-11-01', amount: '200000' })
    await finalizePayroll(db, ctx, '2026-12')
    const november = await getPayrollMonth(db, ctx, '2026-11')
    if ('status' in november) throw new Error('Cần kỳ nháp')
    expect(november.employees[0].advanceRecoveries.map((item) => item.amount)).toEqual([100000])
    expect(november.employees[0].payable).toBe(0)
  })
  it('hai yêu cầu chốt đồng thời chỉ thu hồi ứng một lần', async () => {
    await recordAllowance(db, ctx, { employeeId, day: '2026-12-01', amount: '400000', description: 'Phụ cấp' })
    await recordPaidAdvance(db, { employeeId, paidOn: '2026-12-01', amount: '300000' })
    const results = await Promise.allSettled([finalizePayroll(db, ctx, '2026-12'), finalizePayroll(db, ctx, '2026-12')])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const payroll = await getPayrollMonth(db, ctx, '2026-12')
    if ('status' in payroll) throw new Error('Cần bảng lương tính trực tiếp')
    expect(payroll.employees[0].advanceRecoveries.map((r) => r.amount)).toEqual([300000])
  })
  it('quy chuẩn theo mức lấy tiền cố định, theo thực tế lấy số tiền nhập khi ghi', async () => {
    const fixed = await saveViolationRule(db, ctx, { name: 'Đi trễ', amount: '50000', unit: 'khách' })
    const open = await saveViolationRule(db, ctx, { name: 'Làm hỏng đồ', penaltyType: 'actual' })
    expect(Number(open.amount)).toBe(0)
    const base = { employeeId, day: '2026-12-01' }
    const level = await recordViolation(db, ctx, { ...base, ruleId: fixed.id, amount: '999000' })
    expect(Number(level.amount)).toBe(50000)
    expect(Number(level.ruleAmountSnapshot)).toBe(50000)
    const twice = await recordViolation(db, ctx, { ...base, ruleId: fixed.id, quantity: 2 })
    expect(Number(twice.amount)).toBe(100000)
    expect(Number(twice.ruleAmountSnapshot)).toBe(50000)
    expect(twice.description).toContain('× 2 khách')
    await expect(recordViolation(db, ctx, { ...base, ruleId: fixed.id, quantity: 0 })).rejects.toThrow()
    const actual = await recordViolation(db, ctx, { ...base, ruleId: open.id, amount: '120000' })
    expect(Number(actual.amount)).toBe(120000)
    expect(actual.ruleAmountSnapshot).toBeNull()
    await expect(recordViolation(db, ctx, { ...base, ruleId: open.id })).rejects.toThrow('Cần nhập số tiền phạt')
    await expect(recordViolation(db, ctx, { ...base, ruleId: open.id, amount: '0' })).rejects.toThrow()
    await expect(saveViolationRule(db, ctx, { name: 'Thiếu mức' })).rejects.toThrow()
  })
})
