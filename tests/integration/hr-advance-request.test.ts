import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { auditLogs, hrPayrollDisbursements, hrSalaryAdvances, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { addDays, todayVN } from '@/domain/dates'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { saveEmployee } from '@/modules/hr'
import {
  approveSalaryAdvance,
  cancelSalaryAdvanceRequest,
  listAdvanceApprovers,
  loadAdvanceApproverIds,
  rejectSalaryAdvance,
  requestSalaryAdvance,
  saveAdvanceApprovers,
} from '@/modules/hr-payroll'
import { createTestDb } from '../helpers/db'

const person = (fullName: string, permissions: Permission[] = [], isAdmin = false): AccessContext => ({
  userId: crypto.randomUUID(),
  email: `${crypto.randomUUID()}@example.com`,
  fullName,
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin,
})
const staff = person('Nhân viên')
const approver = person('Duyệt', ['hr_advance_approve'])
const other = person('Người khác', ['hr_advance_approve'])
const noRights = person('Không quyền')
const boss = person('Quản trị', ['hr', 'hr_payroll', 'hr_advance_approve', 'settings'], true)

describe('yêu cầu ứng lương: gửi, duyệt, từ chối, rút', () => {
  let db: DB, employeeId: string
  const request = (over: object = {}) => ({
    amount: '2000000',
    paidOn: addDays(todayVN(), 2),
    method: 'transfer',
    reason: 'Việc gia đình',
    ...over,
  })
  const row = async (id: string) => (await db.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id)))[0]
  const audits = async (id: string) =>
    (await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).map((a) => `${a.entity}:${a.action}`)

  beforeEach(async () => {
    db = await createTestDb()
    await db
      .insert(userProfiles)
      .values(
        [staff, approver, other, noRights, boss].map((p) => ({ id: p.userId, email: p.email, fullName: p.fullName })),
      )
    await db.insert(userPermissions).values([
      { userId: approver.userId, permission: 'hr_advance_approve' },
      { userId: other.userId, permission: 'hr_advance_approve' },
    ])
    employeeId = (
      await saveEmployee(db, boss, {
        fullName: 'Nhân viên',
        group: 'customer_service',
        startDate: '2026-01-01',
        userProfileId: staff.userId,
      })
    ).id
  })

  it('nhân viên có hồ sơ gửi được: trạng thái chờ duyệt, người tạo là chính họ, kỳ thu hồi theo ngày cần', async () => {
    const paidOn = addDays(todayVN(), 2)
    const advance = await requestSalaryAdvance(db, staff, request({ paidOn }))
    expect(advance).toMatchObject({ status: 'requested', createdBy: staff.userId, employeeId, reason: 'Việc gia đình' })
    expect(advance.startMonth).toBe(paidOn.slice(0, 7))
    expect(await audits(advance.id)).toContain('hr_advance:create')
  })

  it('tài khoản không có hồ sơ nhân viên bị từ chối', async () => {
    await expect(requestSalaryAdvance(db, noRights, request())).rejects.toThrow(ValidationError)
  })

  it('gửi lần hai khi còn yêu cầu chờ duyệt bị từ chối bằng lỗi rõ', async () => {
    await requestSalaryAdvance(db, staff, request())
    await expect(requestSalaryAdvance(db, staff, request())).rejects.toThrow('đang có một yêu cầu ứng lương chờ duyệt')
  })

  it('ngày cần trước hôm nay bị từ chối; thiếu lý do bị từ chối', async () => {
    await expect(requestSalaryAdvance(db, staff, request({ paidOn: addDays(todayVN(), -1) }))).rejects.toThrow()
    await expect(requestSalaryAdvance(db, staff, request({ reason: ' ' }))).rejects.toThrow()
  })

  it('rút khi còn chờ duyệt được; người khác rút không được; đã duyệt thì không rút được', async () => {
    const { id } = await requestSalaryAdvance(db, staff, request())
    await expect(cancelSalaryAdvanceRequest(db, noRights, id)).rejects.toThrow()
    await cancelSalaryAdvanceRequest(db, staff, id)
    expect((await row(id)).status).toBe('cancelled')
    const second = await requestSalaryAdvance(db, staff, request())
    await approveSalaryAdvance(db, approver, second.id)
    await expect(cancelSalaryAdvanceRequest(db, staff, second.id)).rejects.toThrow(ValidationError)
  })

  it('người có quyền Duyệt chi duyệt thì sang chờ chi, ghi người duyệt và thời điểm', async () => {
    const { id } = await requestSalaryAdvance(db, staff, request())
    const approved = await approveSalaryAdvance(db, approver, id)
    expect(approved).toMatchObject({ status: 'pending', decidedBy: approver.userId })
    expect(approved.decidedAt).toBeInstanceOf(Date)
    expect(await audits(id)).toContain('hr_advance:update')
  })

  it('người không có quyền và người tự duyệt bị từ chối; người đủ quyền nhưng không được chọn nhận tin vẫn duyệt được', async () => {
    const { id } = await requestSalaryAdvance(db, staff, request())
    await expect(approveSalaryAdvance(db, noRights, id)).rejects.toThrow(ForbiddenError)
    // Danh sách chỉ quyết định ai nhận tin: người đủ quyền ngoài danh sách vẫn duyệt được
    await saveAdvanceApprovers(db, boss, { userIds: [other.userId] })
    expect((await approveSalaryAdvance(db, approver, id)).status).toBe('pending')
    // Nhân viên có quyền duyệt cũng không tự duyệt được yêu cầu của mình
    const self = person('Tự duyệt', ['hr_advance_approve'])
    await db.insert(userProfiles).values({ id: self.userId, email: self.email, fullName: self.fullName })
    await saveEmployee(db, boss, {
      fullName: 'Tự duyệt',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: self.userId,
    })
    await saveAdvanceApprovers(db, boss, { userIds: [] })
    const mine = await requestSalaryAdvance(db, self, request())
    await expect(approveSalaryAdvance(db, self, mine.id)).rejects.toThrow(ForbiddenError)
  })

  it('quản trị viên tự duyệt được yêu cầu của mình, kể cả khi không nằm trong danh sách nhận tin', async () => {
    await saveEmployee(db, boss, {
      fullName: 'Quản trị',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: boss.userId,
    })
    const mine = await requestSalaryAdvance(db, boss, request())
    expect((await approveSalaryAdvance(db, boss, mine.id)).status).toBe('pending')
  })

  it('duyệt vào kỳ đã ghi thực chi bị từ chối', async () => {
    const { id } = await requestSalaryAdvance(db, staff, request())
    const month = (await row(id)).startMonth
    await db.insert(hrPayrollDisbursements).values({ employeeId, month, payrollAmount: '1000000' })
    await expect(approveSalaryAdvance(db, approver, id)).rejects.toThrow('kỳ đã ghi thực chi')
  })

  it('từ chối cần lý do và ghi lý do; xử lý hai lần báo đã xử lý', async () => {
    const { id } = await requestSalaryAdvance(db, staff, request())
    await expect(rejectSalaryAdvance(db, approver, { id, reason: ' ' })).rejects.toThrow()
    const rejected = await rejectSalaryAdvance(db, approver, { id, reason: 'Đã ứng quá hạn mức' })
    expect(rejected).toMatchObject({
      status: 'rejected',
      rejectReason: 'Đã ứng quá hạn mức',
      decidedBy: approver.userId,
    })
    await expect(approveSalaryAdvance(db, approver, id)).rejects.toThrow('đã được xử lý')
    await expect(rejectSalaryAdvance(db, approver, { id, reason: 'x' })).rejects.toThrow('đã được xử lý')
  })

  it('bị từ chối rồi gửi lại được yêu cầu mới', async () => {
    const { id } = await requestSalaryAdvance(db, staff, request())
    await rejectSalaryAdvance(db, approver, { id, reason: 'Chưa đến kỳ' })
    expect((await requestSalaryAdvance(db, staff, request())).status).toBe('requested')
  })

  it('chỉ chọn được người đang hoạt động có quyền Duyệt ứng lương làm người nhận tin', async () => {
    await expect(saveAdvanceApprovers(db, boss, { userIds: [noRights.userId] })).rejects.toThrow(ValidationError)
    expect(await saveAdvanceApprovers(db, boss, { userIds: [approver.userId] })).toEqual([approver.userId])
    expect([...(await loadAdvanceApproverIds(db))!]).toEqual([approver.userId])
    const list = await listAdvanceApprovers(db)
    expect(list.find((p) => p.id === approver.userId)).toMatchObject({ selected: true, active: true })
    expect(list.find((p) => p.id === other.userId)).toMatchObject({ selected: false, active: false })
  })
})
