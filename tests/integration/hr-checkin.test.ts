import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { hrAttendance, hrShiftTemplates, hrShifts, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { saveEmployee } from '@/modules/hr'
import { saveShift } from '@/modules/hr-schedule'
import {
  clockIn,
  clockOut,
  getMyClock,
  saveCheckinLocations,
  saveCheckinSettings,
} from '@/modules/hr-attendance/server/checkin/service'
import { SELF_PICKED_NOTE } from '@/modules/hr-attendance/domain/checkin'
import { createTestDb } from '../helpers/db'

const staff: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'nv@example.com',
  fullName: 'Nhân viên',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: false,
}
const boss: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'ql@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_schedule', 'hr_attendance', 'settings']),
  facilityIds: new Set(),
  isAdmin: true,
}
const at = (time: string) => new Date(`2026-12-09T${time}:00+07:00`)
const here = { lat: 10.8, lng: 106.7, accuracy: 10 }

describe('chấm công theo vị trí', () => {
  let db: DB, employeeId: string, locationId: string
  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values([
      { id: staff.userId, email: staff.email, fullName: staff.fullName },
      { id: boss.userId, email: boss.email, fullName: boss.fullName },
    ])
    locationId = crypto.randomUUID()
    await saveCheckinLocations(db, boss, [
      { id: locationId, name: 'Thảo Điền', lat: 10.8, lng: 106.7, radiusM: null, active: true },
    ])
    staff.facilityIds = new Set()
    employeeId = (
      await saveEmployee(db, boss, {
        fullName: 'Nhân viên',
        group: 'customer_service',
        startDate: '2026-01-01',
        userProfileId: staff.userId,
      })
    ).id
    await saveShift(db, boss, {
      employeeId,
      startsAt: '2026-12-09T08:00:00+07:00',
      endsAt: '2026-12-09T17:00:00+07:00',
    })
  })

  it('vào ca rồi ra ca: ghi giờ và vị trí thẳng vào bảng công', async () => {
    await clockIn(db, staff, here, at('07:58'))
    expect((await getMyClock(db, staff, at('08:30'))).state.kind).toBe('working')
    await clockOut(db, staff, here, at('17:05'))
    const [row] = await db.select().from(hrAttendance).where(eq(hrAttendance.employeeId, employeeId))
    expect(row).toMatchObject({ kind: 'shift', day: '2026-12-09', source: 'checkin' })
    expect(row.actualStart?.toISOString()).toBe(at('07:58').toISOString())
    expect(row.actualEnd?.toISOString()).toBe(at('17:05').toISOString())
    expect(row.checkinPlace).toMatchObject({ facilityId: locationId, locationName: 'Thảo Điền', distanceM: 0 })
    expect(row.checkoutPlace).toMatchObject({ facilityId: locationId })
    expect((await getMyClock(db, staff, at('17:10'))).state.kind).toBe('done')
  })

  it('từ chối khi ngoài bán kính, chưa vào ca mà ra ca, vào ca hai lần', async () => {
    await expect(clockIn(db, staff, { ...here, lat: 10.81 }, at('08:00'))).rejects.toThrow(/cách Thảo Điền/)
    await expect(clockOut(db, staff, here, at('08:00'))).rejects.toThrow(ValidationError)
    await clockIn(db, staff, here, at('08:00'))
    await expect(clockIn(db, staff, here, at('08:01'))).rejects.toThrow(/đã vào ca/)
    expect(await db.select().from(hrAttendance)).toHaveLength(1)
  })

  it('chưa có ca trong khung thì bắt buộc chọn ca, không chọn thì không ghi gì', async () => {
    expect((await getMyClock(db, staff, at('05:00'))).state.kind).toBe('no_shift')
    await expect(clockIn(db, staff, here, at('05:00'))).rejects.toThrow(/chọn ca/)
    expect(await db.select().from(hrAttendance)).toHaveLength(0)
    expect(await db.select().from(hrShifts)).toHaveLength(1)
  })

  it('ca tự chọn ra ca được; ca đã chốt thì nhân viên không đổi sang ca khác', async () => {
    const [early] = await db
      .insert(hrShiftTemplates)
      .values({ name: 'Ca sớm', startTime: '05:00', endTime: '07:00' })
      .returning()
    const [late] = await db
      .insert(hrShiftTemplates)
      .values({ name: 'Ca muộn', startTime: '05:30', endTime: '07:30' })
      .returning()
    await clockIn(db, staff, { ...here, templateId: early.id }, at('05:00'))
    // Đã vào ca: chọn thêm ca khác không tạo ca mới, phải ra ca đang làm trước.
    await expect(clockIn(db, staff, { ...here, templateId: late.id }, at('05:10'))).rejects.toThrow(/đã vào ca/)
    expect(await db.select().from(hrShifts).where(eq(hrShifts.templateId, late.id))).toHaveLength(0)
    await clockOut(db, staff, here, at('07:00'))
    const [done] = await db.select().from(hrAttendance).where(eq(hrAttendance.employeeId, employeeId))
    expect(done.actualEnd?.toISOString()).toBe(at('07:00').toISOString())
    expect(done.checkoutPlace).toMatchObject({ facilityId: locationId })
  })

  it('mở ca đêm sau 0h để ra ca vẫn tìm được lần vào của ca bắt đầu hôm trước', async () => {
    const night = (day: number, time: string) => new Date(`2026-12-${day}T${time}:00+07:00`)
    await saveShift(db, boss, {
      employeeId,
      startsAt: '2026-12-10T22:00:00+07:00',
      endsAt: '2026-12-11T06:00:00+07:00',
    })
    await clockIn(db, staff, here, night(10, '21:55'))
    expect((await getMyClock(db, staff, night(11, '01:00'))).state.kind).toBe('working')
    await clockOut(db, staff, here, night(11, '06:02'))
    const rows = await db.select().from(hrAttendance).where(eq(hrAttendance.employeeId, employeeId))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ day: '2026-12-10' })
    expect(rows[0].actualEnd?.toISOString()).toBe(night(11, '06:02').toISOString())
  })

  it('đổi khung giờ trong cài đặt vẫn giữ nguyên danh sách địa điểm và áp dụng khung mới', async () => {
    await saveCheckinSettings(db, boss, { earlyMinutes: 30, lateMinutes: 60, defaultRadiusM: 100 })
    expect((await getMyClock(db, staff, at('06:30'))).state.kind).toBe('no_shift')
    expect((await getMyClock(db, staff, at('07:45'))).state.kind).toBe('ready')
    await clockIn(db, staff, here, at('07:45'))
  })

  it('tắt hoặc xoá hết địa điểm trên bản đồ thì không chấm công được', async () => {
    await saveCheckinLocations(db, boss, [
      { id: locationId, name: 'Thảo Điền', lat: 10.8, lng: 106.7, radiusM: null, active: false },
    ])
    await expect(clockIn(db, staff, here, at('08:00'))).rejects.toThrow(/Chưa có địa điểm chấm công nào/)
  })

  it('tài khoản chưa liên kết hồ sơ nhân sự không chấm công được', async () => {
    await expect(clockIn(db, boss, here, at('08:00'))).rejects.toThrow(/chưa liên kết/)
  })

  it('cài đặt chấm công và danh sách địa điểm cần quyền Cài đặt', async () => {
    await expect(
      saveCheckinSettings(db, staff, { earlyMinutes: 1, lateMinutes: 1, defaultRadiusM: 50 }),
    ).rejects.toThrow()
    await expect(saveCheckinLocations(db, staff, [])).rejects.toThrow()
  })
  it('chưa có ca thì chọn được mẫu ca đang trong khung: tạo ca từ mẫu rồi chấm công theo ca đó', async () => {
    const [template] = await db
      .insert(hrShiftTemplates)
      .values({ name: 'Ca sớm', startTime: '05:00', endTime: '07:30' })
      .returning()
    await db.insert(hrShiftTemplates).values({ name: 'Ca tối', startTime: '18:00', endTime: '22:00' })
    const clock = await getMyClock(db, staff, at('05:10'))
    expect(clock.choices.map((c) => [c.name, c.assigned, c.availability])).toEqual([
      ['Ca được phân', true, 'early'],
      ['Ca sớm', false, 'open'],
      ['Ca tối', false, 'early'],
    ])
    await clockIn(db, staff, { ...here, templateId: template.id }, at('05:10'))
    const [shift] = await db.select().from(hrShifts).where(eq(hrShifts.templateId, template.id))
    expect(shift).toMatchObject({ employeeId, note: SELF_PICKED_NOTE })
    expect(shift.startsAt.toISOString()).toBe(at('05:00').toISOString())
    const [row] = await db.select().from(hrAttendance).where(eq(hrAttendance.shiftId, shift.id))
    expect(row).toMatchObject({ kind: 'shift', source: 'checkin', day: '2026-12-09' })
    expect(row.plannedStart?.toISOString()).toBe(at('05:00').toISOString())
    expect((await getMyClock(db, staff, at('05:20'))).state.kind).toBe('working')
    await clockOut(db, staff, here, at('09:00'))
    expect((await getMyClock(db, staff, at('09:05'))).state.kind).not.toBe('working')
  })

  it('từ chối mẫu ca chưa tới giờ hoặc đã ngừng dùng', async () => {
    const [evening] = await db
      .insert(hrShiftTemplates)
      .values({ name: 'Ca tối', startTime: '18:00', endTime: '22:00' })
      .returning()
    const [off] = await db
      .insert(hrShiftTemplates)
      .values({ name: 'Ca cũ', startTime: '05:00', endTime: '09:00', active: false })
      .returning()
    await expect(clockIn(db, staff, { ...here, templateId: evening.id }, at('05:10'))).rejects.toThrow(/chưa tới giờ/)
    await expect(clockIn(db, staff, { ...here, templateId: off.id }, at('05:10'))).rejects.toThrow(
      /không còn được dùng/,
    )
    expect(await db.select().from(hrAttendance)).toHaveLength(0)
  })

  it('đã được phân ca: ca đó đứng đầu có nhãn đã phân, kèm các mẫu ca khác', async () => {
    await db.insert(hrShiftTemplates).values({ name: 'Ca trưa', startTime: '09:00', endTime: '18:00' })
    const clock = await getMyClock(db, staff, at('08:00'))
    expect(clock.choices.map((c) => [c.name, c.assigned])).toEqual([
      ['Ca được phân', true],
      ['Ca trưa', false],
    ])
  })

  it('chọn ca khác trùng giờ: ca được phân bị thay bằng ca tự chọn', async () => {
    const [template] = await db
      .insert(hrShiftTemplates)
      .values({ name: 'Ca trưa', startTime: '09:00', endTime: '18:00' })
      .returning()
    await clockIn(db, staff, { ...here, templateId: template.id }, at('08:00'))
    const shifts = await db.select().from(hrShifts)
    expect(shifts.filter((s) => !s.deletedAt)).toMatchObject([{ templateId: template.id, note: SELF_PICKED_NOTE }])
    expect(shifts.filter((s) => s.deletedAt)).toHaveLength(1)
  })

  it('chọn ca khác không trùng giờ: ca được phân giữ nguyên', async () => {
    const [template] = await db
      .insert(hrShiftTemplates)
      .values({ name: 'Ca sớm', startTime: '05:00', endTime: '07:30' })
      .returning()
    await clockIn(db, staff, { ...here, templateId: template.id }, at('07:00'))
    expect((await db.select().from(hrShifts)).filter((s) => !s.deletedAt)).toHaveLength(2)
  })
})
