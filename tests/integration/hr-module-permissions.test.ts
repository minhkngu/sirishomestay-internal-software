import { beforeEach, describe, expect, it } from 'vitest'
import { hrAttendance, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError } from '@/domain/errors'
import { getEmployee, listEmployeeOptions, saveEmployee } from '@/modules/hr'
import { listAttendanceMonthShifts, listMonthShifts, saveShift } from '@/modules/hr-schedule'
import {
  generateHousekeepingShifts,
  listAttendanceForPayroll,
  listAttendanceMonth,
  listScheduleLeaves,
  listWorkWeekdays,
  listHolidays,
  saveEmploymentTerms,
  saveHoliday,
} from '@/modules/hr-attendance'
import { getPayrollMonth, listViolationRules, saveViolationRule } from '@/modules/hr-payroll'
import { createTestDb } from '../helpers/db'

const context = (...permissions: Permission[]): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Kiểm thử',
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin: permissions.includes('settings'),
})
describe('quyền độc lập giữa các module nhân sự', () => {
  let db: DB, employeeId: string
  beforeEach(async () => {
    db = await createTestDb()
    employeeId = (
      await saveEmployee(db, context('hr'), {
        fullName: 'An',
        group: 'customer_service',
        startDate: '2026-01-01',
        bankAccount: '001234',
      })
    ).id
  })
  it('quyền lịch chỉ thấy thông tin chọn nhân viên và không đọc hồ sơ hoặc lương', async () => {
    const scheduler = context('hr_schedule')
    const options = await listEmployeeOptions(db, scheduler, 'hr_schedule')
    expect(options).toEqual([
      { id: employeeId, fullName: 'An', group: 'customer_service', startDate: '2026-01-01', endDate: null },
    ])
    expect(JSON.stringify(options)).not.toContain('001234')
    await saveShift(db, scheduler, {
      employeeId,
      startsAt: '2026-12-01T08:00:00+07:00',
      endsAt: '2026-12-01T17:00:00+07:00',
    })
    await expect(getEmployee(db, scheduler, employeeId)).rejects.toThrow(ForbiddenError)
    await expect(getPayrollMonth(db, scheduler, '2026-12')).rejects.toThrow(ForbiddenError)
    await expect(listAttendanceMonth(db, scheduler, '2026-12')).rejects.toThrow(ForbiddenError)
  })
  it('quyền lịch chỉ thấy ngày nghỉ cần xếp lịch, không thấy loại nghỉ và ghi chú', async () => {
    const authorId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: authorId, fullName: 'Quản lý', email: 'manager@example.com' })
    await db
      .insert(hrAttendance)
      .values({ employeeId, day: '2026-12-02', kind: 'unpaid_leave', note: 'riêng tư', createdBy: authorId })
    const leaves = await listScheduleLeaves(db, context('hr_schedule_view'), '2026-12')
    expect(leaves).toEqual([{ id: expect.any(String), employeeId, day: '2026-12-02', name: 'An' }])
    expect(Object.keys(leaves[0]).sort()).toEqual(['day', 'employeeId', 'id', 'name'])
    expect(JSON.stringify(leaves)).not.toContain('riêng tư')
    await expect(listScheduleLeaves(db, context('hr_attendance_view'), '2026-12')).rejects.toThrow(ForbiddenError)
  })
  it('quyền chấm công đọc được ca cần chấm, không có quyền lịch hoặc lương', async () => {
    const viewer = context('hr_attendance_view')
    expect(await listAttendanceMonthShifts(db, viewer, '2026-12')).toEqual([])
    expect(await listAttendanceMonth(db, viewer, '2026-12')).toEqual([])
    await expect(listMonthShifts(db, viewer, '2026-12')).rejects.toThrow(ForbiddenError)
    await expect(getPayrollMonth(db, viewer, '2026-12')).rejects.toThrow(ForbiddenError)
    await expect(getEmployee(db, viewer, employeeId)).rejects.toThrow(ForbiddenError)
  })
  it('quyền bảng lương chỉ lấy danh sách nguồn công tối thiểu', async () => {
    const viewer = context('hr_payroll_view')
    expect(await listAttendanceForPayroll(db, viewer, '2026-12')).toEqual([])
    expect((await getPayrollMonth(db, viewer, '2026-12')).month).toBe('2026-12')
    await expect(listAttendanceMonth(db, viewer, '2026-12')).rejects.toThrow(ForbiddenError)
    await expect(getEmployee(db, viewer, employeeId)).rejects.toThrow(ForbiddenError)
  })
  it('cài đặt chung cần quyền Cài đặt; Xem không thể thay đổi', async () => {
    const viewer = context('settings_view'),
      editor = context('settings')
    expect(await listHolidays(db, viewer)).toEqual([])
    expect(await listViolationRules(db, viewer)).toEqual([])
    await expect(saveHoliday(db, viewer, { day: '2026-12-02', name: 'Ngày lễ', multiplier: '3' })).rejects.toThrow(
      ForbiddenError,
    )
    await expect(saveViolationRule(db, context('hr_payroll'), { name: 'Vi phạm', amount: '50000' })).rejects.toThrow(
      ForbiddenError,
    )
    await saveHoliday(db, editor, { day: '2026-12-02', name: 'Ngày lễ', multiplier: '3' })
    await saveViolationRule(db, editor, { name: 'Vi phạm', amount: '50000' })
    expect(await listHolidays(db, viewer)).toHaveLength(1)
    expect(await listViolationRules(db, viewer)).toHaveLength(1)
  })
  it('thứ làm việc không kèm lương hay giờ, và cần quyền lịch hoặc công', async () => {
    const employee = await saveEmployee(db, context('hr'), {
      fullName: 'Buồng phòng',
      group: 'housekeeping',
      startDate: '2026-01-01',
    })
    await saveEmploymentTerms(db, context('hr'), {
      employeeId: employee.id,
      effectiveDate: '2026-01-01',
      monthlySalary: '7500000',
      weeklySchedule: { '1': { start: '08:00', end: '17:00', breakMinutes: 60 }, '0': null },
    })
    for (const permission of ['hr_schedule_view', 'hr_attendance_view'] as const) {
      const rows = await listWorkWeekdays(db, context(permission), '2026-12')
      expect(rows).toEqual([{ employeeId: employee.id, effectiveDate: '2026-01-01', weekdays: [1] }])
      expect(Object.keys(rows[0]).sort()).toEqual(['effectiveDate', 'employeeId', 'weekdays'])
    }
    await expect(listWorkWeekdays(db, context('hr_payroll'), '2026-12')).rejects.toThrow(ForbiddenError)
  })
  it('người phân lịch tạo được ca chuẩn mà không đọc mức lương', async () => {
    const employee = await saveEmployee(db, context('hr'), {
      fullName: 'Buồng phòng',
      group: 'housekeeping',
      startDate: '2026-01-01',
    })
    await saveEmploymentTerms(db, context('hr'), {
      employeeId: employee.id,
      effectiveDate: '2026-01-01',
      monthlySalary: '7500000',
      weeklySchedule: { '1': { start: '08:00', end: '17:00', breakMinutes: 60 } },
    })
    const scheduler = context('hr_schedule')
    expect(
      await generateHousekeepingShifts(db, scheduler, { employeeId: employee.id, weekStart: '2026-11-30' }),
    ).toHaveLength(1)
    await expect(getEmployee(db, scheduler, employee.id)).rejects.toThrow(ForbiddenError)
  })
})
