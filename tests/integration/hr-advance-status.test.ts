import '@/modules/registrations'
import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { auditLogs, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import { listAdjustments, recordSalaryAdvance, setSalaryAdvanceStatus } from '@/modules/hr-payroll'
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

describe('trạng thái chi của khoản ứng lương', () => {
  let db: DB, advanceId: string
  const editor = context('hr', 'hr_payroll')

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
    })
    advanceId = advance.id
  })

  it('khoản mới ghi ở trạng thái chờ chi, chưa có thời điểm chi', async () => {
    const { advances } = await listAdjustments(db, editor)
    expect(advances[0].status).toBe('pending')
    expect(advances[0].disbursedAt).toBeNull()
  })

  it('đánh dấu đã chi lưu thời điểm chi, chuyển về chờ chi thì xoá thời điểm', async () => {
    const paid = await setSalaryAdvanceStatus(db, editor, { id: advanceId, status: 'paid' })
    expect(paid.status).toBe('paid')
    expect(paid.disbursedAt).toBeInstanceOf(Date)

    const back = await setSalaryAdvanceStatus(db, editor, { id: advanceId, status: 'pending' })
    expect(back.status).toBe('pending')
    expect(back.disbursedAt).toBeNull()
  })

  it('chỉ quyền bảng lương được đổi trạng thái; trạng thái lạ bị từ chối', async () => {
    await expect(
      setSalaryAdvanceStatus(db, context('hr_payroll_view'), { id: advanceId, status: 'paid' }),
    ).rejects.toThrow()
    await expect(setSalaryAdvanceStatus(db, editor, { id: advanceId, status: 'done' })).rejects.toThrow()
  })

  it('hai lần bấm Chi đồng thời chỉ đổi trạng thái và ghi nhật ký một lần', async () => {
    const results = await Promise.all([
      setSalaryAdvanceStatus(db, editor, { id: advanceId, status: 'paid' }),
      setSalaryAdvanceStatus(db, editor, { id: advanceId, status: 'paid' }),
    ])
    expect(results.every((r) => r.status === 'paid')).toBe(true)
    expect(results[0].disbursedAt?.getTime()).toBe(results[1].disbursedAt?.getTime())
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, advanceId))
    expect(logs.filter((l) => l.summary === 'Đánh dấu khoản ứng lương đã chi')).toHaveLength(1)
  })
})
