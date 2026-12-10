import { beforeEach, describe, expect, it } from 'vitest'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import {
  saveShiftTemplate,
  listShiftTemplatesForSettings,
  listShiftTemplateOptions,
  saveShift,
  listMonthShifts,
} from '@/modules/hr-schedule'
import { saveEmployee } from '@/modules/hr'
import { localDateTimeToIso } from '@/domain/hr-schedule'
import { templateDateTimes } from '@/modules/hr-schedule/domain/shift-template'
import { createTestDb } from '../helpers/db'

const ctx: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['settings', 'hr_schedule', 'hr']),
  facilityIds: new Set(),
  isAdmin: true,
}
describe('mẫu ca làm việc', () => {
  let db: DB
  beforeEach(async () => {
    db = await createTestDb()
  })
  it('lưu, sửa, ngừng sử dụng và chỉ trả mẫu đang dùng cho lịch', async () => {
    const created = await saveShiftTemplate(db, ctx, {
      name: 'Ca đêm',
      startTime: '22:00',
      endTime: '06:00',
      active: true,
    })
    expect(await listShiftTemplateOptions(db, ctx)).toMatchObject([
      { id: created.id, name: 'Ca đêm', startTime: '22:00', endTime: '06:00' },
    ])
    await saveShiftTemplate(db, ctx, {
      id: created.id,
      name: 'Ca khuya',
      startTime: '23:00',
      endTime: '06:00',
      active: false,
    })
    expect(await listShiftTemplateOptions(db, ctx)).toEqual([])
    expect(await listShiftTemplatesForSettings(db, ctx)).toMatchObject([
      { id: created.id, name: 'Ca khuya', active: false },
    ])
  })
  it('chặn người không có quyền sửa cài đặt và giờ không hợp lệ', async () => {
    const viewer: AccessContext = { ...ctx, isAdmin: false, permissions: new Set(['hr_schedule']) }
    await expect(
      saveShiftTemplate(db, viewer, { name: 'Ca sáng', startTime: '08:00', endTime: '17:00', active: true }),
    ).rejects.toThrow()
    await expect(
      saveShiftTemplate(db, ctx, { name: 'Ca sai', startTime: '24:30', endTime: '17:00', active: true }),
    ).rejects.toThrow()
  })
  it('quyền xem lịch chỉ nhận tên và giờ, không được quản lý mẫu', async () => {
    await saveShiftTemplate(db, ctx, { name: 'Ca sáng', startTime: '08:00', endTime: '17:00', active: true })
    const viewer: AccessContext = { ...ctx, isAdmin: false, permissions: new Set(['hr_schedule_view']) }
    const options = await listShiftTemplateOptions(db, viewer)
    expect(options).toHaveLength(1)
    expect(Object.keys(options[0]).sort()).toEqual(['endTime', 'id', 'name', 'startTime'])
    await expect(listShiftTemplatesForSettings(db, viewer)).rejects.toThrow()
    await expect(
      saveShiftTemplate(db, viewer, { name: 'Ca khác', startTime: '09:00', endTime: '18:00' }),
    ).rejects.toThrow()
  })
  it('sửa mẫu không đổi giờ của ca đã tạo từ mẫu', async () => {
    const employee = await saveEmployee(db, ctx, {
      fullName: 'Nhân viên',
      group: 'customer_service',
      startDate: '2026-01-01',
    })
    const template = await saveShiftTemplate(db, ctx, {
      name: 'Ca đêm',
      startTime: '22:00',
      endTime: '06:00',
      active: true,
    })
    const times = templateDateTimes('2026-12-02', template)
    await saveShift(db, ctx, {
      employeeId: employee.id,
      startsAt: localDateTimeToIso(times.start),
      endsAt: localDateTimeToIso(times.end),
    })
    await saveShiftTemplate(db, ctx, {
      id: template.id,
      name: 'Ca đêm',
      startTime: '20:00',
      endTime: '05:00',
      active: true,
    })
    const [shift] = await listMonthShifts(db, ctx, '2026-12')
    expect(shift.startsAt).toBe('2026-12-02T15:00:00.000Z')
    expect(shift.endsAt).toBe('2026-12-02T23:00:00.000Z')
  })
})
