import { beforeEach, describe, expect, it } from 'vitest'
import { auditLogs, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError } from '@/domain/errors'
import { getEmployee, listEmployees, saveEmployee } from '@/modules/hr'
import { createTestDb } from '../helpers/db'

const context = (permissions: Permission[]): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Kiểm thử',
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin: false,
})
const input = { fullName: 'Nguyễn An', group: 'customer_service', startDate: '2026-01-01', bankAccount: '001234' }

describe('hồ sơ nhân sự', () => {
  let db: DB
  beforeEach(async () => {
    db = await createTestDb()
  })
  it('giới hạn quyền và che số tài khoản trong danh sách và nhật ký', async () => {
    const saved = await saveEmployee(db, context(['hr']), input)
    const viewer = context(['hr_view'])
    expect((await getEmployee(db, viewer, saved.id)).bankAccount).toContain('1234')
    expect((await getEmployee(db, viewer, saved.id)).bankAccount).not.toBe('001234')
    expect((await getEmployee(db, context(['hr']), saved.id)).bankAccount).toBe('001234')
    const listed = await listEmployees(db, viewer)
    expect(listed[0].bankAccountMasked).toContain('1234')
    expect(JSON.stringify(listed)).not.toContain('001234')
    expect(JSON.stringify(await db.select().from(auditLogs))).not.toContain('001234')
    await expect(listEmployees(db, context([]))).rejects.toThrow(ForbiddenError)
    await expect(saveEmployee(db, viewer, input)).rejects.toThrow(ForbiddenError)
  })
  it('không liên kết một tài khoản với hai hồ sơ', async () => {
    const id = crypto.randomUUID()
    await db.insert(userProfiles).values({ id, fullName: 'Người dùng', email: 'user@example.com' })
    await saveEmployee(db, context(['hr']), { ...input, userProfileId: id })
    await expect(saveEmployee(db, context(['hr']), { ...input, userProfileId: id })).rejects.toThrow()
  })
})
