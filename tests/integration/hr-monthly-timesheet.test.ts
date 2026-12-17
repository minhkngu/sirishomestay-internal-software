import { beforeEach, describe, expect, it } from 'vitest'
import type { DB } from '@/db/client'
import { userProfiles } from '@/db'
import type { AccessContext } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import { listMonthShifts } from '@/modules/hr-schedule'
import { saveMonthlyTimesheet } from '@/modules/hr-attendance/server/attendance/service'
import { listAttendanceMonth, saveAttendance } from '@/modules/hr-attendance'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_schedule', 'hr_attendance']),
  facilityIds: new Set(),
  isAdmin: false,
}
describe('lưu lịch và công theo tháng', () => {
  let db: DB
  let employeeId: string
  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: ctx.userId, fullName: ctx.fullName, email: ctx.email })
    employeeId = (await saveEmployee(db, ctx, { fullName: 'A', group: 'customer_service', startDate: '2026-01-01' })).id
  })
  const entry = (day: string, start: string, end: string) => ({
    day,
    expectedShift: null,
    expectedAttendance: null,
    shift: { startsAt: `${day}T${start}:00+07:00`, endsAt: `${day}T${end}:00+07:00` },
    attendance: null,
  })
  it('rollback toàn bộ khi một ngày không hợp lệ', async () => {
    await expect(
      saveMonthlyTimesheet(db, ctx, {
        employeeId,
        month: '2026-12',
        days: [entry('2026-12-01', '08:00', '17:00'), entry('2026-12-02', '17:00', '08:00')],
      }),
    ).rejects.toThrow()
    expect(await listMonthShifts(db, ctx, '2026-12')).toHaveLength(0)
  })
  it('không ghi ca khi thiếu quyền sửa lịch', async () => {
    const viewer: AccessContext = { ...ctx, permissions: new Set(['hr_attendance']) }
    await expect(
      saveMonthlyTimesheet(db, viewer, { employeeId, month: '2026-12', days: [entry('2026-12-01', '08:00', '17:00')] }),
    ).rejects.toThrow()
    expect(await listMonthShifts(db, ctx, '2026-12')).toHaveLength(0)
  })
  it('không ghi đè ca đã được tạo sau khi mở biểu mẫu', async () => {
    const input = { employeeId, month: '2026-12', days: [entry('2026-12-01', '08:00', '17:00')] }
    await saveMonthlyTimesheet(db, ctx, input)
    await expect(saveMonthlyTimesheet(db, ctx, input)).rejects.toThrow('đã thay đổi')
    expect(await listMonthShifts(db, ctx, '2026-12')).toHaveLength(1)
  })
  it('tạo ca và công cùng ngày trong một lần lưu', async () => {
    const day = '2026-12-01'
    await saveMonthlyTimesheet(db, ctx, {
      employeeId,
      month: '2026-12',
      days: [
        {
          ...entry(day, '08:00', '17:00'),
          attendance: { actualStart: `${day}T08:15:00+07:00`, actualEnd: `${day}T17:00:00+07:00` },
        },
      ],
    })
    const shifts = await listMonthShifts(db, ctx, '2026-12')
    const records = await listAttendanceMonth(db, ctx, '2026-12')
    expect(shifts).toHaveLength(1)
    expect(records).toHaveLength(1)
    expect(records[0].shiftId).toBe(shifts[0].id)
  })
  it('rollback ca nếu không có quyền sửa công', async () => {
    const day = '2026-12-01'
    const scheduler: AccessContext = { ...ctx, permissions: new Set(['hr_schedule']) }
    await expect(
      saveMonthlyTimesheet(db, scheduler, {
        employeeId,
        month: '2026-12',
        days: [
          {
            ...entry(day, '08:00', '17:00'),
            attendance: { actualStart: `${day}T08:15:00+07:00`, actualEnd: `${day}T17:00:00+07:00` },
          },
        ],
      }),
    ).rejects.toThrow()
    expect(await listMonthShifts(db, ctx, '2026-12')).toHaveLength(0)
  })
  it('báo rõ bản ghi tăng ca qua đêm giao với giờ công', async () => {
    await saveAttendance(db, ctx, {
      employeeId,
      day: '2026-12-01',
      kind: 'overtime',
      actualStart: '2026-12-01T23:37:00+07:00',
      actualEnd: '2026-12-02T13:37:00+07:00',
    })
    await expect(
      saveMonthlyTimesheet(db, ctx, {
        employeeId,
        month: '2026-12',
        days: [
          {
            ...entry('2026-12-02', '08:00', '17:00'),
            attendance: { actualStart: '2026-12-02T08:00:00+07:00', actualEnd: '2026-12-02T17:00:00+07:00' },
          },
        ],
      }),
    ).rejects.toThrow('Tăng ca 01/12/2026 23:37 – 02/12/2026 13:37')
    expect(await listMonthShifts(db, ctx, '2026-12')).toHaveLength(0)
  })
})
