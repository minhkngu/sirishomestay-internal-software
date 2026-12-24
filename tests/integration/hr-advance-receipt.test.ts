import '@/modules/registrations'
import { beforeEach, describe, expect, it } from 'vitest'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import { finalizePayroll, recordSalaryAdvance, updateSalaryAdvance } from '@/modules/hr-payroll'
import { confirmUpload, listFiles, requestUpload } from '@/modules/platform/server/files/service'
import type { StorageAdapter } from '@/modules/platform/server/storage/types'
import { createTestDb } from '../helpers/db'

const userId = crypto.randomUUID()
const context = (...permissions: Permission[]): AccessContext => ({
  userId,
  email: 'hr@example.com',
  fullName: 'Quản lý',
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin: false,
})
const storage = { createUploadUrl: async (key: string) => `memory:${key}` } as unknown as StorageAdapter

describe('biên nhận ứng lương', () => {
  let db: DB, advanceId: string, employeeId: string
  const editor = context('hr', 'hr_payroll')
  const upload = (ctx: AccessContext, ownerId: string, contentType = 'image/jpeg') =>
    requestUpload(db, ctx, storage, { ownerType: 'advance_receipt', ownerId, contentType })

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: userId, email: editor.email, fullName: editor.fullName })
    const employee = await saveEmployee(db, editor, {
      fullName: 'An',
      group: 'customer_service',
      startDate: '2026-01-01',
    })
    const advance = await recordSalaryAdvance(db, editor, {
      employeeId: employee.id,
      paidOn: '2026-12-01',
      amount: '300000',
      method: 'transfer',
    })
    expect(advance.method).toBe('transfer')
    advanceId = advance.id
    employeeId = employee.id
  })

  it('chỉ quyền bảng lương được tải lên; quyền xem chỉ xem được', async () => {
    const { fileId } = await upload(editor, advanceId)
    await confirmUpload(db, editor, fileId)
    expect(await listFiles(db, context('hr_payroll_view'), 'advance_receipt', advanceId)).toHaveLength(1)
    await expect(upload(context('hr_payroll_view'), advanceId)).rejects.toThrow()
    await expect(listFiles(db, context('hr'), 'advance_receipt', advanceId)).rejects.toThrow()
  })

  it('từ chối khoản ứng không tồn tại và tệp không phải ảnh', async () => {
    await expect(upload(editor, crypto.randomUUID())).rejects.toThrow()
    await expect(upload(editor, advanceId, 'application/pdf')).rejects.toThrow('Chỉ nhận ảnh')
  })

  it('sửa được khoản ứng khi kỳ còn mở, bị chặn sau khi chốt', async () => {
    const data = { id: advanceId, employeeId, paidOn: '2026-12-02', amount: '200000' }
    const updated = await updateSalaryAdvance(db, editor, { ...data, method: 'cash' })
    expect(Number(updated.amount)).toBe(200000)
    expect(updated.method).toBe('cash')
    // Kỳ thu hồi theo tháng của ngày ứng.
    expect(updated.startMonth).toBe('2026-12')
    await expect(updateSalaryAdvance(db, context('hr_payroll_view'), data)).rejects.toThrow()
    await finalizePayroll(db, editor, '2026-12')
    await expect(updateSalaryAdvance(db, editor, data)).rejects.toThrow('đã ghi thực chi')
  })
})
