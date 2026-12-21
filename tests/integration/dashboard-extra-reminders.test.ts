import { beforeEach, describe, expect, it } from 'vitest'
import '@/modules/registrations'
import { hrPayrollVersions, purchases, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { getDashboard } from '@/modules/dashboard/server/dashboard/service'
import { saveEmployee } from '@/modules/hr'
import { saveAttendance } from '@/modules/hr-attendance'
import { saveShift } from '@/modules/hr-schedule'
import { createTestDb } from '../helpers/db'

const TODAY = '2026-12-10'
const ctxOf = (perms: Permission[]): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'q@example.com',
  fullName: 'Quản lý',
  permissions: new Set(perms),
  facilityIds: new Set(),
  isAdmin: true,
})

describe('nhắc việc từ module đăng ký (mua hàng, lương, chấm công)', () => {
  let db: DB
  let ctx: AccessContext
  let employeeId: string
  beforeEach(async () => {
    db = await createTestDb()
    ctx = ctxOf(['purchasing', 'hr', 'hr_schedule', 'hr_attendance', 'hr_payroll'])
    await db.insert(userProfiles).values({ id: ctx.userId, email: ctx.email, fullName: ctx.fullName })
    employeeId = (await saveEmployee(db, ctx, { fullName: 'An', group: 'customer_service', startDate: '2026-01-01' }))
      .id
  })

  it('lô mua hàng chưa nhận hiện thẻ, lô đã nhận thì không', async () => {
    await db.insert(purchases).values([
      { code: 'MH-1', name: 'Quạt', quantity: 2, createdBy: ctx.userId },
      { code: 'MH-2', name: 'Đèn', quantity: 1, state: 'received', createdBy: ctx.userId },
    ])
    const { reminders } = await getDashboard(db, ctx, TODAY)
    const card = reminders.find((r) => r.kind === 'purchase_waiting')
    expect(card?.count).toBe(1)
    expect(card?.items[0].label).toContain('MH-1')
  })

  it('chưa chốt lương tháng trước thì nhắc; chốt rồi hoặc trước ngày 5 thì không', async () => {
    expect((await getDashboard(db, ctx, TODAY)).reminders.some((r) => r.kind === 'payroll_not_finalized')).toBe(true)
    expect((await getDashboard(db, ctx, '2026-12-03')).reminders.some((r) => r.kind === 'payroll_not_finalized')).toBe(
      false,
    )
    await db
      .insert(hrPayrollVersions)
      .values({ month: '2026-11', version: 1, status: 'finalized', snapshot: {}, finalizedBy: ctx.userId })
    expect((await getDashboard(db, ctx, TODAY)).reminders.some((r) => r.kind === 'payroll_not_finalized')).toBe(false)
  })

  it('ca trong mấy ngày qua chưa chấm công thì nhắc; đã chấm thì thôi', async () => {
    const shift = await saveShift(db, ctx, {
      employeeId,
      startsAt: '2026-12-08T08:00:00+07:00',
      endsAt: '2026-12-08T17:00:00+07:00',
    })
    const before = (await getDashboard(db, ctx, TODAY)).reminders.find((r) => r.kind === 'attendance_missing')
    expect(before?.count).toBe(1)
    await saveAttendance(db, ctx, {
      employeeId,
      shiftId: shift.id,
      day: '2026-12-08',
      kind: 'shift',
      actualStart: '2026-12-08T08:00:00+07:00',
      actualEnd: '2026-12-08T17:00:00+07:00',
    })
    expect((await getDashboard(db, ctx, TODAY)).reminders.some((r) => r.kind === 'attendance_missing')).toBe(false)
  })

  it('không có quyền thì không hiện thẻ', async () => {
    await db.insert(purchases).values({ code: 'MH-1', name: 'Quạt', quantity: 2, createdBy: ctx.userId })
    const none = { ...ctxOf(['tenants']), isAdmin: false }
    const kinds = (await getDashboard(db, none, TODAY)).reminders.map((r) => r.kind)
    expect(kinds).not.toContain('purchase_waiting')
    expect(kinds).not.toContain('payroll_not_finalized')
    expect(kinds).not.toContain('attendance_missing')
  })
})
