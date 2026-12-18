import { beforeEach, describe, expect, it } from 'vitest'
import { hrAttendance, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { saveEmployee } from '@/modules/hr'
import { snapshotLeave } from '@/modules/hr-attendance/server/attendance/leave-notify'
import { createTestDb } from '../helpers/db'

const userId = crypto.randomUUID()
const editor: AccessContext = {
  userId,
  email: 'hr@example.com',
  fullName: 'Quản lý',
  permissions: new Set(['hr', 'hr_attendance']),
  facilityIds: new Set(),
  isAdmin: false,
}

describe('chụp thông tin ngày nghỉ để báo Telegram', () => {
  let db: DB, employeeId: string
  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: userId, email: editor.email, fullName: editor.fullName })
    const employee = await saveEmployee(db, editor, {
      fullName: 'An',
      group: 'customer_service',
      startDate: '2026-01-01',
    })
    employeeId = employee.id
  })

  it('trả tên nhân viên, loại nghỉ, ngày; bản ghi không phải nghỉ thì trả null', async () => {
    const [leave] = await db
      .insert(hrAttendance)
      .values({
        employeeId,
        day: '2026-12-12',
        kind: 'unpaid_leave',
        noNotice: true,
        note: 'Việc nhà',
        createdBy: userId,
      })
      .returning()
    const [overtime] = await db
      .insert(hrAttendance)
      .values({ employeeId, day: '2026-12-13', kind: 'overtime', createdBy: userId })
      .returning()

    expect(await snapshotLeave(db, leave.id)).toMatchObject({
      employeeName: 'An',
      kind: 'unpaid_leave',
      noNotice: true,
      day: '2026-12-12',
      note: 'Việc nhà',
    })
    expect(await snapshotLeave(db, overtime.id)).toBeNull()
    expect(await snapshotLeave(db, crypto.randomUUID())).toBeNull()
  })
})
