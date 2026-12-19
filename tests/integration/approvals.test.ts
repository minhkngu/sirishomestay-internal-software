import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, files, hrShiftTemplates, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { getApprovals } from '@/modules/approvals'
import { saveEmployee } from '@/modules/hr'
import {
  createCorrection,
  submitCorrection,
  approveCorrection,
} from '@/modules/hr-attendance/server/corrections/service'
import { recordSalaryAdvance, setSalaryAdvanceStatus } from '@/modules/hr-payroll'
import '@/modules/registrations'
import { approveRequest, createRequest, returnRequest } from '@/modules/payments/server/requests/service'
import { createTestDb } from '../helpers/db'

describe('trang Duyệt', () => {
  let db: DB, facilityId: string, templateId: string, employeeId: string
  let sender: AccessContext, approver: AccessContext, payer: AccessContext
  let hr: AccessContext, staff: AccessContext, outsider: AccessContext

  async function user(name: string, permissions: Permission[], isAdmin = false): Promise<AccessContext> {
    const userId = crypto.randomUUID()
    const email = `${userId}@test.invalid`
    await db.insert(userProfiles).values({ id: userId, email, fullName: name })
    return {
      userId,
      email,
      fullName: name,
      permissions: new Set(permissions),
      facilityIds: new Set([facilityId]),
      isAdmin,
    }
  }

  beforeEach(async () => {
    db = await createTestDb()
    const [facility] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    facilityId = facility.id
    sender = await user('An', ['payments'])
    approver = await user('Bình', ['payments_approve'])
    payer = await user('Chi', ['payments_pay', 'cashbook'])
    hr = await user('Hà', ['hr', 'hr_attendance', 'hr_payroll'])
    staff = await user('Nhân viên', [])
    outsider = await user('Người ngoài', [])
    employeeId = (
      await saveEmployee(db, hr, {
        fullName: 'Nhân viên',
        group: 'customer_service',
        startDate: '2026-01-01',
        userProfileId: staff.userId,
      })
    ).id
    templateId = (
      await db.insert(hrShiftTemplates).values({ name: 'Sáng', startTime: '08:00', endTime: '16:00' }).returning()
    )[0].id
  })

  const payment = () =>
    createRequest(db, sender, {
      lines: [
        {
          type: 'manual_repair',
          facilityId,
          title: 'Sửa máy lạnh',
          amount: 850000,
          payee: { name: 'Anh Năm', bankName: 'MB', bankAccount: '0123456789', bankAccountName: 'NGUYEN VAN NAM' },
        },
      ],
    })
  const correction = async () => {
    const { id } = await createCorrection(
      db,
      staff,
      {
        kind: 'missing',
        day: '2026-12-08',
        templateId,
        startTime: '08:00',
        endTime: '16:00',
        reason: 'Quên chấm công',
      },
      new Date('2026-12-11T12:00:00+07:00'),
    )
    await db.insert(files).values({
      storageKey: `test/${id}`,
      contentType: 'image/webp',
      ownerType: 'attendance_request',
      ownerId: id,
      uploadedBy: staff.userId,
      confirmedAt: new Date(),
    })
    await submitCorrection(db, staff, id)
    return id
  }
  const advance = () =>
    recordSalaryAdvance(db, hr, { employeeId, paidOn: '2026-12-01', amount: '300000', method: 'cash' })

  it('mỗi người chỉ thấy loại đơn mình có quyền', async () => {
    await payment()
    await correction()
    await advance()
    const kindsOf = async (ctx: AccessContext) =>
      [...new Set((await getApprovals(db, ctx)).waiting.map((i) => i.kind))].sort()

    const { waiting } = await getApprovals(db, hr)
    // Mỗi đơn mở thẳng tới bản ghi của nó, không về trang danh sách chung.
    expect(waiting.find((i) => i.kind === 'attendance')?.href).toMatch(/^\/hr\/corrections\/[0-9a-f-]{36}$/)
    expect(waiting.find((i) => i.kind === 'advance')?.href).toMatch(
      /^\/hr\/advances\?month=\d{4}-\d{2}&focus=[0-9a-f-]{36}$/,
    )
    expect((await getApprovals(db, approver)).waiting[0].href).toMatch(/^\/payments\/[0-9a-f-]{36}$/)

    expect(await kindsOf(approver)).toEqual(['payment'])
    expect(await kindsOf(hr)).toEqual(['advance', 'attendance'])
    expect(await kindsOf(outsider)).toEqual([])
  })

  it('nhân viên thấy yêu cầu sửa chấm công mình đã gửi, kể cả sau khi duyệt, không thấy của người khác', async () => {
    const id = await correction()
    const mine = await getApprovals(db, staff)
    expect(mine.waiting).toHaveLength(1)
    expect(mine.waiting[0]).toMatchObject({ kind: 'attendance', id, action: null, stateLabel: 'Chờ duyệt' })
    expect((await getApprovals(db, outsider)).waiting).toHaveLength(0)

    await approveCorrection(db, hr, id)
    const after = await getApprovals(db, staff)
    expect(after.waiting).toHaveLength(0)
    expect(after.history[0]).toMatchObject({ id, state: 'done', decidedByName: 'Hà' })
    expect((await getApprovals(db, outsider)).history).toHaveLength(0)
  })

  it('đề nghị chi: người duyệt có nút Duyệt, người gửi chỉ xem; duyệt xong chờ chi rồi vào Lịch sử', async () => {
    const { id } = await payment()
    expect((await getApprovals(db, approver)).waiting[0]).toMatchObject({
      id,
      action: 'approve',
      stateLabel: 'Chờ duyệt',
    })
    expect((await getApprovals(db, sender)).waiting[0]).toMatchObject({ id, action: null })

    await approveRequest(db, approver, { id, revision: 1 })
    // Người chi còn việc phải làm (chi tiền) nên đơn vẫn ở Cần xử lý.
    expect((await getApprovals(db, payer)).waiting[0]).toMatchObject({ id, action: 'pay', stateLabel: 'Chờ chi' })
    // Người duyệt đã xong phần mình: đơn sang Lịch sử với tên người duyệt.
    const mine = await getApprovals(db, approver)
    expect(mine.waiting).toHaveLength(0)
    expect(mine.history[0]).toMatchObject({ id, state: 'done', decidedByName: 'Bình' })
  })

  it('đề nghị chi bị từ chối vào Lịch sử kèm lý do và người từ chối', async () => {
    const { id } = await payment()
    await returnRequest(db, approver, { id, revision: 1, reason: 'Thiếu báo giá' })
    const { waiting, history } = await getApprovals(db, approver)
    expect(waiting).toHaveLength(0)
    expect(history[0]).toMatchObject({
      id,
      state: 'rejected',
      stateLabel: 'Từ chối',
      reason: 'Thiếu báo giá',
      decidedByName: 'Bình',
    })
  })

  it('sửa chấm công: chờ duyệt rồi vào Lịch sử khi được duyệt', async () => {
    const id = await correction()
    expect((await getApprovals(db, hr)).waiting.find((i) => i.id === id)).toMatchObject({
      kind: 'attendance',
      action: 'approve',
    })
    await approveCorrection(db, hr, id)
    const { waiting, history } = await getApprovals(db, hr)
    expect(waiting.find((i) => i.id === id)).toBeUndefined()
    expect(history.find((i) => i.id === id)).toMatchObject({
      state: 'done',
      stateLabel: 'Đã duyệt',
      decidedByName: 'Hà',
    })
  })

  it('ứng lương: chờ chi ở Cần xử lý, đã chi ở Lịch sử; người chỉ xem không có nút chi', async () => {
    const { id } = await advance()
    expect((await getApprovals(db, hr)).waiting[0]).toMatchObject({ id, action: 'pay', amount: 300000 })
    const viewer = await user('Xem', ['hr_payroll_view'])
    expect((await getApprovals(db, viewer)).waiting[0]).toMatchObject({ id, action: null })

    await setSalaryAdvanceStatus(db, hr, { id, status: 'paid' })
    const { waiting, history } = await getApprovals(db, hr)
    expect(waiting).toHaveLength(0)
    expect(history[0]).toMatchObject({ id, state: 'done', stateLabel: 'Đã chi' })
  })
})
