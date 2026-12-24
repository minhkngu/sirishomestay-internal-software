import '@/modules/registrations'
import { beforeEach, describe, expect, it } from 'vitest'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { deleteEmployee, saveEmployee } from '@/modules/hr'
import {
  deleteEmploymentTerms,
  deleteHoliday,
  listHolidays,
  saveEmploymentTerms,
  saveHoliday,
} from '@/modules/hr-attendance'
import {
  deleteAdjustment,
  deleteSalaryAdvance,
  deleteViolationRule,
  finalizePayroll,
  recordAllowance,
  recordSalaryAdvance,
  recordViolation,
  saveViolationRule,
  updateAllowance,
  updateViolation,
} from '@/modules/hr-payroll'
import type { StorageAdapter } from '@/modules/platform'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'hr@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_payroll', 'settings']),
  facilityIds: new Set(),
  isAdmin: true,
}
const storage = { delete: async () => {} } as unknown as StorageAdapter

describe('sửa, xoá trong nhân sự', () => {
  let db: DB, employeeId: string
  const day = '2026-12-01'
  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: ctx.userId, email: ctx.email, fullName: ctx.fullName })
    employeeId = (await saveEmployee(db, ctx, { fullName: 'An', group: 'customer_service', startDate: '2026-01-01' }))
      .id
  })

  it('sửa vi phạm giữ mức đã lưu; quy chuẩn đã dùng chỉ ngừng sử dụng', async () => {
    const rule = await saveViolationRule(db, ctx, { name: 'Đi trễ', amount: '50000' })
    const event = await recordViolation(db, ctx, { employeeId, day, ruleId: rule.id })
    await saveViolationRule(db, ctx, { id: rule.id, name: 'Đi trễ', amount: '90000' })
    const updated = await updateViolation(db, ctx, {
      id: event.id,
      employeeId,
      day,
      ruleId: rule.id,
      quantity: 3,
      note: 'ba khách',
    })
    expect(Number(updated.amount)).toBe(150000)
    expect(updated.note).toBe('ba khách')
    expect(await deleteViolationRule(db, ctx, rule.id)).toEqual({
      message: 'Quy chuẩn đã dùng nên chuyển sang ngừng sử dụng',
    })
    await deleteAdjustment(db, ctx, event.id)
    expect(await deleteViolationRule(db, ctx, rule.id)).toEqual({ message: 'Đã xoá' })
  })

  it('được sửa dữ liệu kỳ cũ nhưng bảo vệ khoản ứng đã phân bổ', async () => {
    const allowance = await recordAllowance(db, ctx, { employeeId, day, amount: '400000', description: 'Phụ cấp' })
    const advance = await recordSalaryAdvance(db, ctx, {
      employeeId,
      paidOn: day,
      amount: '100000',
    })
    await saveEmploymentTerms(db, ctx, { employeeId, effectiveDate: day, hourlyRate: '40000' })
    await saveHoliday(db, ctx, { day, name: 'Lễ', multiplier: '2' })
    await finalizePayroll(db, ctx, '2026-12')
    // Điều chỉnh trừ lưu số âm.
    const cut = await recordAllowance(db, ctx, { employeeId, day, amount: '-50000', description: 'Trừ thưởng' })
    expect(Number(cut.amount)).toBe(-50000)
    const change = { id: allowance.id, employeeId, day, amount: '1', description: 'Đổi' }
    await expect(updateAllowance(db, ctx, change)).resolves.toBeDefined()
    await expect(deleteAdjustment(db, ctx, allowance.id)).resolves.toBeUndefined()
    await expect(deleteSalaryAdvance(db, ctx, storage, advance.id)).rejects.toThrow('đã ghi thực chi')
    await expect(deleteHoliday(db, ctx, day)).resolves.toBeUndefined()
  })

  it('đổi được ngày của ngày lễ; thêm hay đổi trùng ngày đều báo lỗi', async () => {
    const base = { name: 'Lễ', multiplier: '2' }
    await saveHoliday(db, ctx, { ...base, day })
    await saveHoliday(db, ctx, { ...base, day: '2026-12-24', name: 'Giáng sinh' })
    await expect(saveHoliday(db, ctx, { ...base, day })).rejects.toThrow('đã có ngày lễ')
    await expect(saveHoliday(db, ctx, { ...base, previousDay: day, day: '2026-12-24' })).rejects.toThrow(
      'đã có ngày lễ',
    )
    await saveHoliday(db, ctx, { ...base, previousDay: day, day: '2026-12-25' })
    expect((await listHolidays(db, ctx)).map((h) => h.day)).toEqual(['2026-12-24', '2026-12-25'])
  })

  it('xoá mức lương, khoản ứng; hồ sơ chỉ xoá được khi chưa có dữ liệu', async () => {
    const terms = await saveEmploymentTerms(db, ctx, { employeeId, effectiveDate: day, hourlyRate: '40000' })
    const advance = await recordSalaryAdvance(db, ctx, {
      employeeId,
      paidOn: day,
      amount: '100000',
    })
    await expect(deleteEmployee(db, ctx, employeeId)).rejects.toThrow('đã có dữ liệu')
    await deleteSalaryAdvance(db, ctx, storage, advance.id)
    await deleteEmploymentTerms(db, ctx, terms.id)
    await deleteEmployee(db, ctx, employeeId)
    await expect(deleteEmployee(db, ctx, employeeId)).rejects.toThrow()
  })
})
