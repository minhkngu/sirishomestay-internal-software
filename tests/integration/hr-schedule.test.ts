import { beforeEach, describe, expect, it } from 'vitest'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { saveEmployee } from '@/modules/hr'
import {
  deleteShift,
  listMonthShifts,
  listMyMonthShifts,
  listMyWeekShifts,
  listWeekShifts,
  saveShift,
} from '@/modules/hr-schedule'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_schedule', 'hr_attendance', 'hr_payroll', 'settings']),
  facilityIds: new Set(),
  isAdmin: false,
}
describe('lịch nhân sự', () => {
  let db: DB
  let a: string
  let b: string
  beforeEach(async () => {
    db = await createTestDb()
    a = (await saveEmployee(db, ctx, { fullName: 'A', group: 'customer_service', startDate: '2026-01-01' })).id
    b = (await saveEmployee(db, ctx, { fullName: 'B', group: 'customer_service', startDate: '2026-01-01' })).id
  })
  it('chặn ca trùng qua đêm, cho phép tiếp giáp, chuyển người và xóa', async () => {
    const shift = await saveShift(db, ctx, {
      employeeId: a,
      startsAt: '2026-12-01T22:00:00+07:00',
      endsAt: '2026-12-02T06:00:00+07:00',
    })
    await expect(
      saveShift(db, ctx, { employeeId: a, startsAt: '2026-12-02T05:00:00+07:00', endsAt: '2026-12-02T07:00:00+07:00' }),
    ).rejects.toThrow(ValidationError)
    await saveShift(db, ctx, {
      employeeId: a,
      startsAt: '2026-12-02T06:00:00+07:00',
      endsAt: '2026-12-02T07:00:00+07:00',
    })
    await saveShift(db, ctx, { ...shift, employeeId: b })
    expect((await listWeekShifts(db, ctx, '2026-11-30')).filter((s) => s.employeeId === b)).toHaveLength(1)
    await deleteShift(db, ctx, shift.id)
    expect((await listWeekShifts(db, ctx, '2026-11-30')).filter((s) => s.employeeId === b)).toHaveLength(0)
    await saveShift(db, ctx, { employeeId: b, startsAt: shift.startsAt, endsAt: shift.endsAt })
  })
  it('hai yêu cầu đồng thời chỉ giữ một ca trùng giờ', async () => {
    const input = { employeeId: a, startsAt: '2026-12-03T22:00:00+07:00', endsAt: '2026-12-04T06:00:00+07:00' }
    const results = await Promise.allSettled([saveShift(db, ctx, input), saveShift(db, ctx, input)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect((await listWeekShifts(db, ctx, '2026-11-30')).filter((shift) => shift.employeeId === a)).toHaveLength(1)
  })
  it('lịch cá nhân chỉ lấy ca của tài khoản liên kết, không có quyền ghi', async () => {
    const userId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: userId, fullName: 'Nhân viên', email: 'employee@example.com' })
    await saveEmployee(db, ctx, {
      id: a,
      fullName: 'A',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: userId,
    })
    await saveShift(db, ctx, {
      employeeId: a,
      startsAt: '2026-12-01T08:00:00+07:00',
      endsAt: '2026-12-01T12:00:00+07:00',
    })
    await saveShift(db, ctx, {
      employeeId: b,
      startsAt: '2026-12-01T08:00:00+07:00',
      endsAt: '2026-12-01T12:00:00+07:00',
    })
    const personal: AccessContext = { ...ctx, userId, permissions: new Set() }
    const shifts = await listMyWeekShifts(db, personal, '2026-11-30')
    expect(shifts).toHaveLength(1)
    expect(shifts[0]).not.toHaveProperty('employeeId')
    const viewer: AccessContext = { ...personal, permissions: new Set(['hr_schedule_view']) }
    expect(await listWeekShifts(db, viewer, '2026-11-30')).toHaveLength(2)
    await expect(
      saveShift(db, viewer, {
        employeeId: b,
        startsAt: '2026-12-01T14:00:00+07:00',
        endsAt: '2026-12-01T15:00:00+07:00',
      }),
    ).rejects.toThrow(ForbiddenError)
    await expect(listWeekShifts(db, personal, '2026-11-30')).rejects.toThrow(ForbiddenError)
    await expect(
      saveShift(db, personal, {
        employeeId: b,
        startsAt: '2026-12-01T14:00:00+07:00',
        endsAt: '2026-12-01T15:00:00+07:00',
      }),
    ).rejects.toThrow(ForbiddenError)
  })
  it('lịch tháng bao gồm phần ca qua ranh giới và lịch cá nhân chỉ thấy ca của mình', async () => {
    const userId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: userId, fullName: 'Nhân viên', email: 'employee-month@example.com' })
    await saveEmployee(db, ctx, {
      id: a,
      fullName: 'A',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: userId,
    })
    await saveShift(db, ctx, {
      employeeId: a,
      startsAt: '2026-12-31T22:00:00+07:00',
      endsAt: '2027-01-01T06:00:00+07:00',
    })
    await saveShift(db, ctx, {
      employeeId: b,
      startsAt: '2027-01-15T08:00:00+07:00',
      endsAt: '2027-01-15T12:00:00+07:00',
    })
    expect(await listMonthShifts(db, ctx, '2026-12')).toHaveLength(1)
    expect(await listMonthShifts(db, ctx, '2027-01')).toHaveLength(2)
    const personal: AccessContext = { ...ctx, userId, permissions: new Set() }
    const shifts = await listMyMonthShifts(db, personal, '2027-01')
    expect(shifts).toHaveLength(1)
    expect(shifts[0]).not.toHaveProperty('employeeId')
    await expect(listMonthShifts(db, personal, '2027-01')).rejects.toThrow(ForbiddenError)
  })
})
