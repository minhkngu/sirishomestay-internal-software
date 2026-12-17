import { describe, expect, it } from 'vitest'
import { hrAttendance, hrPayrollVersions, userProfiles } from '@/db'
import type { AccessContext } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import { listMyAttendanceMonth } from '@/modules/hr-attendance'
import { getMyFinalizedPayroll, recordBonus } from '@/modules/hr-payroll'
import { createTestDb } from '../helpers/db'

const context = (userId: string, admin = false): AccessContext => ({
  userId,
  email: `${userId}@example.com`,
  fullName: 'Kiểm thử',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: admin,
})
describe('dữ liệu nhân sự cá nhân', () => {
  it('chỉ trả công và dòng lương hiện tại của tài khoản liên kết', async () => {
    const db = await createTestDb()
    const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]
    for (const id of ids) await db.insert(userProfiles).values({ id, email: `${id}@example.com`, fullName: id })
    const admin = context(ids[2], true)
    const a = await saveEmployee(db, admin, {
      fullName: 'An',
      group: 'housekeeping',
      startDate: '2026-01-01',
      userProfileId: ids[0],
    })
    const b = await saveEmployee(db, admin, {
      fullName: 'Bình',
      group: 'housekeeping',
      startDate: '2026-01-01',
      userProfileId: ids[1],
    })
    await db.insert(hrAttendance).values([
      { employeeId: a.id, day: '2026-12-01', kind: 'unpaid_leave', createdBy: ids[2] },
      { employeeId: b.id, day: '2026-12-02', kind: 'paid_leave', createdBy: ids[2] },
    ])
    await db.insert(hrAttendance).values({
      employeeId: b.id,
      day: '2026-11-30',
      kind: 'variance',
      actualStart: new Date('2026-11-30T22:00:00+07:00'),
      actualEnd: new Date('2026-12-01T06:00:00+07:00'),
      createdBy: ids[2],
      note: 'Giờ của Bình',
    })
    const attendance = await listMyAttendanceMonth(db, context(ids[0]), '2026-12')
    expect(attendance.map((item) => item.day)).toEqual(['2026-12-01'])
    expect(JSON.stringify(attendance)).not.toContain(b.id)
    expect(JSON.stringify(attendance)).not.toContain('Giờ của Bình')
    expect(await listMyAttendanceMonth(db, context(ids[1]), '2026-12')).toHaveLength(2)
    expect(await listMyAttendanceMonth(db, context(ids[2]), '2026-12')).toEqual([])
    await recordBonus(db, admin, { employeeId: a.id, day: '2026-12-01', amount: '100', description: 'Thưởng An' })
    await recordBonus(db, admin, { employeeId: b.id, day: '2026-12-01', amount: '200', description: 'Thưởng Bình' })
    expect((await getMyFinalizedPayroll(db, context(ids[0]), '2026-12'))?.payable).toBe(100)
    const snapshot = {
      month: '2026-12',
      total: 9999,
      missing: [],
      evidence: { secret: b.id },
      employees: [
        { employeeId: a.id, fullName: 'An', gross: 100, payable: 100, lines: [], missing: [], advanceRecoveries: [] },
        { employeeId: b.id, fullName: 'Bình', gross: 200, payable: 200, lines: [], missing: [], advanceRecoveries: [] },
      ],
    }
    await db
      .insert(hrPayrollVersions)
      .values({ month: '2026-12', version: 1, status: 'finalized', snapshot, finalizedBy: ids[2] })
    const payroll = await getMyFinalizedPayroll(db, context(ids[0]), '2026-12')
    expect(payroll?.payable).toBe(100)
    expect((await getMyFinalizedPayroll(db, context(ids[1]), '2026-12'))?.payable).toBe(200)
    expect(await getMyFinalizedPayroll(db, context(ids[2]), '2026-12')).toBeNull()
    expect(JSON.stringify(payroll)).not.toContain(b.id)
    expect(JSON.stringify(payroll)).not.toContain('9999')
    await db.update(hrPayrollVersions).set({ status: 'reopened' })
    expect((await getMyFinalizedPayroll(db, context(ids[0]), '2026-12'))?.payable).toBe(100)
  })
})
