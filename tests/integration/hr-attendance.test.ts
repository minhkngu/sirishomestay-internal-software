import { beforeEach, describe, expect, it } from 'vitest'
import { hrPayrollVersions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { saveEmployee } from '@/modules/hr'
import { deleteShift, saveShift } from '@/modules/hr-schedule'
import {
  generateHousekeepingShifts,
  deleteAttendance,
  listAttendanceMonth,
  listEmploymentTerms,
  resolveTerms,
  saveAttendance,
  saveEmploymentTerms,
} from '@/modules/hr-attendance'
import { getPayrollMonth } from '@/modules/hr-payroll'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'hr@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_schedule', 'hr_attendance', 'hr_payroll', 'settings']),
  facilityIds: new Set(),
  isAdmin: false,
}
describe('điều khoản và chấm công', () => {
  let db: DB, employeeId: string
  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: ctx.userId, email: ctx.email, fullName: ctx.fullName })
    employeeId = (await saveEmployee(db, ctx, { fullName: 'An', group: 'customer_service', startDate: '2026-01-01' }))
      .id
  })
  it('chọn mức giá gần nhất và thay mức cùng ngày', async () => {
    await saveEmploymentTerms(db, ctx, { employeeId, effectiveDate: '2026-01-01', hourlyRate: '40000' })
    await saveEmploymentTerms(db, ctx, { employeeId, effectiveDate: '2027-01-01', hourlyRate: '45000' })
    await saveEmploymentTerms(db, ctx, { employeeId, effectiveDate: '2027-01-01', hourlyRate: '46000' })
    const terms = await listEmploymentTerms(db, ctx, employeeId)
    expect(terms).toHaveLength(2)
    expect(Number(resolveTerms(terms, '2026-12-31')?.hourlyRate)).toBe(40000)
    expect(Number(resolveTerms(terms, '2027-01-01')?.hourlyRate)).toBe(46000)
  })
  it('giữ giờ dự kiến sau khi xóa ca, cho phép ghi thiếu mốc', async () => {
    const shift = await saveShift(db, ctx, {
      employeeId,
      startsAt: '2026-12-01T22:00:00+07:00',
      endsAt: '2026-12-02T06:00:00+07:00',
    })
    await saveAttendance(db, ctx, {
      employeeId,
      shiftId: shift.id,
      day: '2026-12-01',
      kind: 'shift',
      actualStart: '2026-12-01T22:00:00+07:00',
    })
    await deleteShift(db, ctx, shift.id)
    const [record] = await listAttendanceMonth(db, ctx, '2026-12')
    expect(record.plannedStart?.toISOString()).toBe(shift.startsAt)
    expect(record.plannedEnd?.toISOString()).toBe(shift.endsAt)
    expect(record.actualEnd).toBeNull()
  })
  it('ca đã có chấm công đổi được giờ, không đổi được nhân viên hoặc ngày', async () => {
    const shift = await saveShift(db, ctx, {
      employeeId,
      startsAt: '2026-12-01T08:00:00+07:00',
      endsAt: '2026-12-01T12:00:00+07:00',
    })
    await saveAttendance(db, ctx, {
      employeeId,
      shiftId: shift.id,
      day: '2026-12-01',
      kind: 'shift',
      actualStart: shift.startsAt,
      actualEnd: shift.endsAt,
    })
    const other = await saveEmployee(db, ctx, { fullName: 'Bình', group: 'customer_service', startDate: '2026-01-01' })
    await expect(saveShift(db, ctx, { ...shift, employeeId: other.id })).rejects.toThrow(ValidationError)
    await expect(
      saveShift(db, ctx, { ...shift, startsAt: '2026-12-02T08:00:00+07:00', endsAt: '2026-12-02T12:00:00+07:00' }),
    ).rejects.toThrow(ValidationError)
    await saveShift(db, ctx, { ...shift, endsAt: '2026-12-01T13:00:00+07:00' })
    const [record] = await listAttendanceMonth(db, ctx, '2026-12')
    expect(record.plannedEnd?.toISOString()).toBe('2026-12-01T06:00:00.000Z')
    expect(record.actualEnd?.toISOString()).toBe(shift.endsAt)
    await expect(saveShift(db, ctx, { ...shift, note: 'Ghi chú' })).resolves.toMatchObject({ note: 'Ghi chú' })
  })
  it('chặn ghi trùng ngày nghỉ cả ngày nhưng cho phép sửa chính bản ghi', async () => {
    const leave = await saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'unpaid_leave' })
    await expect(saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'paid_leave' })).rejects.toThrow(
      ValidationError,
    )
    await expect(saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'unpaid_leave' })).rejects.toThrow(
      ValidationError,
    )
    await expect(
      saveAttendance(db, ctx, { id: leave.id, employeeId, day: '2026-12-02', kind: 'unpaid_leave', note: 'Đã sửa' }),
    ).resolves.toMatchObject({ note: 'Đã sửa' })
  })
  it('xóa ngày nghỉ nhập nhầm và cập nhật danh sách chấm công', async () => {
    const leave = await saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'unpaid_leave' })
    await deleteAttendance(db, ctx, leave.id)
    expect(await listAttendanceMonth(db, ctx, '2026-12')).toEqual([])
  })
  it('xóa chấm công sai để ghi lại ca', async () => {
    const shift = await saveShift(db, ctx, {
      employeeId,
      startsAt: '2026-12-01T08:00:00+07:00',
      endsAt: '2026-12-01T12:00:00+07:00',
    })
    const record = await saveAttendance(db, ctx, {
      employeeId,
      shiftId: shift.id,
      day: '2026-12-01',
      kind: 'shift',
      actualStart: shift.startsAt,
      actualEnd: shift.endsAt,
    })
    await deleteAttendance(db, ctx, record.id)
    await expect(saveShift(db, ctx, { ...shift, endsAt: '2026-12-01T13:00:00+07:00' })).resolves.toBeDefined()
  })
  it('không xóa ngày nghỉ khi thiếu quyền; cho sửa dữ liệu kỳ cũ', async () => {
    const leave = await saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'unpaid_leave' })
    await expect(deleteAttendance(db, { ...ctx, permissions: new Set() }, leave.id)).rejects.toThrow(ForbiddenError)
    await db
      .insert(hrPayrollVersions)
      .values({ month: '2026-12', version: 1, status: 'finalized', snapshot: {}, finalizedBy: ctx.userId })
    await deleteAttendance(db, ctx, leave.id)
    expect(await listAttendanceMonth(db, ctx, '2026-12')).toHaveLength(0)
  })
  it('không cho nghỉ cả ngày và làm lễ cùng ngày', async () => {
    await saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'unpaid_leave' })
    await expect(saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'holiday_work' })).rejects.toThrow(
      ValidationError,
    )
  })
  it('không ghi nghỉ cả ngày trùng tăng ca, kể cả qua nửa đêm', async () => {
    await saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'unpaid_leave' })
    await expect(
      saveAttendance(db, ctx, {
        employeeId,
        day: '2026-12-01',
        kind: 'overtime',
        actualStart: '2026-12-01T22:00:00+07:00',
        actualEnd: '2026-12-02T01:00:00+07:00',
      }),
    ).rejects.toThrow(ValidationError)
    await saveAttendance(db, ctx, {
      employeeId,
      day: '2026-12-04',
      kind: 'overtime',
      actualStart: '2026-12-04T08:00:00+07:00',
      actualEnd: '2026-12-04T10:00:00+07:00',
    })
    await expect(saveAttendance(db, ctx, { employeeId, day: '2026-12-04', kind: 'paid_leave' })).rejects.toThrow(
      ValidationError,
    )
  })
  it('nghỉ cả ngày trùng công thì chỉ đúng bản ghi công xung đột', async () => {
    await saveAttendance(db, ctx, {
      employeeId,
      day: '2026-12-04',
      kind: 'overtime',
      actualStart: '2026-12-04T08:00:00+07:00',
      actualEnd: '2026-12-04T10:00:00+07:00',
    })
    await expect(saveAttendance(db, ctx, { employeeId, day: '2026-12-04', kind: 'paid_leave' })).rejects.toThrow(
      /Tăng ca.*04\/12\/2026 08:00.*10:00/,
    )
  })
  it('tạo lại lịch chuẩn không tạo ca trùng', async () => {
    const employee = await saveEmployee(db, ctx, { fullName: 'Bình', group: 'housekeeping', startDate: '2026-01-01' })
    await saveEmploymentTerms(db, ctx, {
      employeeId: employee.id,
      effectiveDate: '2026-01-01',
      monthlySalary: '7500000',
      weeklySchedule: { '1': { start: '08:00', end: '17:00', breakMinutes: 60 } },
    })
    expect(
      await generateHousekeepingShifts(db, ctx, { employeeId: employee.id, weekStart: '2026-11-30' }),
    ).toHaveLength(1)
    expect(
      await generateHousekeepingShifts(db, ctx, { employeeId: employee.id, weekStart: '2026-11-30' }),
    ).toHaveLength(0)
  })
  it('không cho ghi công lễ thủ công cho buồng phòng', async () => {
    const employee = await saveEmployee(db, ctx, { fullName: 'Bình', group: 'housekeeping', startDate: '2026-01-01' })
    await expect(
      saveAttendance(db, ctx, { employeeId: employee.id, day: '2026-12-02', kind: 'holiday_work' }),
    ).rejects.toThrow('tính tự động')
  })
  it('buồng phòng không có nghỉ có lương, chỉ ghi được nghỉ không lương', async () => {
    const employee = await saveEmployee(db, ctx, { fullName: 'Bình', group: 'housekeeping', startDate: '2026-01-01' })
    await expect(
      saveAttendance(db, ctx, { employeeId: employee.id, day: '2026-12-02', kind: 'paid_leave' }),
    ).rejects.toThrow('không có nghỉ có lương')
    const leave = await saveAttendance(db, ctx, { employeeId: employee.id, day: '2026-12-02', kind: 'unpaid_leave' })
    expect(leave.kind).toBe('unpaid_leave')
  })
  it('phát hiện làm lễ qua nửa đêm trùng ngày nghỉ hôm sau', async () => {
    await saveAttendance(db, ctx, { employeeId, day: '2026-12-02', kind: 'unpaid_leave' })
    await expect(
      saveAttendance(db, ctx, {
        employeeId,
        day: '2026-12-01',
        kind: 'holiday_work',
        actualStart: '2026-12-01T22:00:00+07:00',
        actualEnd: '2026-12-02T06:00:00+07:00',
      }),
    ).rejects.toThrow(ValidationError)
  })
  it('chụp khoảng nghỉ chuẩn và không trừ thiếu công trùng giờ nghỉ', async () => {
    const employee = await saveEmployee(db, ctx, { fullName: 'Bình', group: 'housekeeping', startDate: '2026-01-01' })
    await saveEmploymentTerms(db, ctx, {
      employeeId: employee.id,
      effectiveDate: '2026-01-01',
      monthlySalary: '7500000',
      weeklySchedule: { '1': { start: '08:00', end: '17:00', breakMinutes: 30, breakStart: '16:30' } },
    })
    const attendance = await saveAttendance(db, ctx, {
      employeeId: employee.id,
      day: '2026-11-30',
      kind: 'variance',
      actualStart: '2026-11-30T08:00:00+07:00',
      actualEnd: '2026-11-30T16:45:00+07:00',
    })
    expect(attendance.plannedBreaks).toHaveLength(1)
    const payroll = await getPayrollMonth(db, ctx, '2026-11')
    if ('status' in payroll) throw new Error('Cần bảng lương nháp')
    expect(
      payroll.employees.find((row) => row.employeeId === employee.id)?.lines.filter((line) => line.kind === 'variance'),
    ).toHaveLength(0)
  })
})

describe('nhập chấm công từ Excel', () => {
  it('xem trước không ghi gì, nhập thật thì ghi và ca qua ngày tính sang hôm sau', async () => {
    const { previewAttendanceImport, runAttendanceImport } =
      await import('@/modules/hr-attendance/server/attendance/import')
    const db = await createTestDb()
    await db.insert(userProfiles).values({ id: ctx.userId, email: ctx.email, fullName: ctx.fullName })
    const employeeId = (
      await saveEmployee(db, ctx, { fullName: 'Bảo', group: 'customer_service', startDate: '2026-01-01' })
    ).id
    await saveShift(db, ctx, {
      employeeId,
      startsAt: '2026-12-01T18:00:00+07:00',
      endsAt: '2026-12-02T03:00:00+07:00',
    })
    const rows = [
      { row: 2, employee: 'bao', day: '2026-12-01', start: '17:57', end: '04:54', note: null },
      { row: 3, employee: 'Bảo', day: '2026-12-05', start: '09:00', end: '18:00', note: null },
    ]
    const preview = await previewAttendanceImport(db, ctx, rows)
    expect(preview.map((i) => i.action)).toEqual(['create', 'create'])
    expect(await listAttendanceMonth(db, ctx, '2026-12')).toHaveLength(0)
    const result = await runAttendanceImport(db, ctx, rows)
    expect(result.map((i) => i.action)).toEqual(['create', 'create'])
    const records = await listAttendanceMonth(db, ctx, '2026-12')
    expect(records).toHaveLength(2)
    const record = records.find((r) => r.day === '2026-12-01')!
    expect(record.actualEnd?.toISOString()).toBe('2026-12-01T21:54:00.000Z')
    expect(result[1].warning).toMatch(/Chưa có ca/)
    expect(result[0].warning).toBeUndefined()
    expect(record.shiftId).not.toBeNull()
    expect(records.find((r) => r.day === '2026-12-05')?.shiftId).toBeNull()
    const { attendanceTemplateRows } = await import('@/modules/hr-attendance/server/attendance/import')
    const template = await attendanceTemplateRows(db, ctx, '2026-12')
    expect(template).toHaveLength(31)
    expect(template[0]).toEqual(['Bảo', '01/12/2026', '', '', ''])
    expect(await attendanceTemplateRows(db, ctx, '2025-12')).toHaveLength(0)
    const again = await previewAttendanceImport(db, ctx, [rows[0]])
    expect(again[0].action).toBe('update')
  })
})
