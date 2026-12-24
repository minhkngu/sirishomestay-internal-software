import { beforeEach, describe, expect, it } from 'vitest'
import { hrSalaryAdvances, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import {
  deleteSalaryAdvance,
  getPayrollMonth,
  recordAllowance,
  recordSalaryAdvance,
  setSalaryAdvanceStatus,
  updateSalaryAdvance,
} from '@/modules/hr-payroll'
import type { StorageAdapter } from '@/modules/platform'
import { createTestDb } from '../helpers/db'

const storage = { delete: async () => {} } as unknown as StorageAdapter
const userId = crypto.randomUUID()
const ctx: AccessContext = {
  userId,
  email: 'hr@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_payroll', 'settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('yêu cầu ứng lương và bảng lương', () => {
  let db: DB, employeeId: string

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: userId, email: ctx.email, fullName: ctx.fullName })
    const employee = await saveEmployee(db, ctx, { fullName: 'An', group: 'customer_service', startDate: '2026-01-01' })
    employeeId = employee.id
    await recordAllowance(db, ctx, { employeeId, day: '2026-12-01', amount: '1000000', description: 'Phụ cấp' })
  })

  const insertAdvance = async (status: string, amount = 400000) =>
    (
      await db
        .insert(hrSalaryAdvances)
        .values({
          employeeId,
          paidOn: '2026-12-05',
          amount: String(amount),
          startMonth: '2026-12',
          status,
          createdBy: userId,
        })
        .returning()
    )[0]

  const payable = async () => {
    const draft = await getPayrollMonth(db, ctx, '2026-12')
    if ('status' in draft) throw new Error('Cần bảng lương tính trực tiếp')
    return draft.employees[0].payable
  }

  it.each(['requested', 'rejected', 'cancelled'])('bảng lương không trừ khoản %s', async (status) => {
    await insertAdvance(status)
    expect(await payable()).toBe(1_000_000)
  })

  it('khoản chờ chi và đã chi vẫn được trừ như cũ', async () => {
    await insertAdvance('pending', 300000)
    await insertAdvance('paid', 200000)
    expect(await payable()).toBe(500_000)
  })

  it('ghi trực tiếp vẫn vào chờ chi như cũ', async () => {
    const row = await recordSalaryAdvance(db, ctx, { employeeId, paidOn: '2026-12-05', amount: '300000' })
    expect(row.status).toBe('pending')
  })

  it('nhân sự không sửa, xoá, đổi trạng thái được khoản đang chờ duyệt', async () => {
    const row = await insertAdvance('requested')
    await expect(
      updateSalaryAdvance(db, ctx, { id: row.id, employeeId, paidOn: '2026-12-05', amount: '500000' }),
    ).rejects.toThrow('đang chờ duyệt')
    await expect(deleteSalaryAdvance(db, ctx, storage, row.id)).rejects.toThrow('đang chờ duyệt')
    await expect(setSalaryAdvanceStatus(db, ctx, { id: row.id, status: 'paid' })).rejects.toThrow('đang chờ duyệt')
  })

  it('hai yêu cầu chờ duyệt của một nhân viên: lần chèn thứ hai vi phạm chỉ mục duy nhất', async () => {
    await insertAdvance('requested')
    await expect(insertAdvance('requested')).rejects.toThrow()
    // Khoản đã đóng thì gửi lại được
    await insertAdvance('rejected')
  })
})
