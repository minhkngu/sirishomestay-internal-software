import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, files, hrShiftTemplates, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { getApprovals } from '@/modules/approvals'
import { OWN_REQUEST_REASON } from '@/domain/approvals'
import { saveEmployee } from '@/modules/hr'
import {
  createCorrection,
  submitCorrection,
  approveCorrection,
} from '@/modules/hr-attendance/server/corrections/service'
import {
  approveSalaryAdvance,
  cancelSalaryAdvanceRequest,
  recordSalaryAdvance,
  rejectSalaryAdvance,
  requestSalaryAdvance,
  setSalaryAdvanceStatus,
} from '@/modules/hr-payroll'
import { addDays, todayVN } from '@/domain/dates'
import '@/modules/registrations'
import { approveRequest, createRequest, returnRequest } from '@/modules/payments/server/requests/service'
import { createTestDb } from '../helpers/db'

/** Mọi đơn đang chờ mà người xem thấy, không lặp giữa các góc xem. */
async function waitingFor(db: DB, ctx: AccessContext) {
  const { todo, sent, watching, history } = await getApprovals(db, ctx)
  const waiting = [...new Map([...todo, ...sent, ...watching].map((i) => [i.key, i])).values()]
  return { todo, sent, watching, history, waiting }
}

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
    approver = await user('Bình', ['payments_approve', 'hr_advance_approve'])
    payer = await user('Chi', ['payments_pay', 'cashbook'])
    hr = await user('Hà', ['hr', 'hr_attendance', 'hr_attendance_approve', 'hr_payroll'])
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
    await requestSalaryAdvance(db, staff, {
      amount: '300000',
      paidOn: addDays(todayVN(), 2),
      method: 'cash',
      reason: 'Việc gia đình',
    })
    const kindsOf = async (ctx: AccessContext) =>
      [...new Set((await waitingFor(db, ctx)).waiting.map((i) => i.kind))].sort()

    const { waiting } = await waitingFor(db, hr)
    // Mỗi đơn mở thẳng tới bản ghi của nó, không về trang danh sách chung.
    expect(waiting.find((i) => i.kind === 'attendance')?.href).toMatch(/^\/hr\/corrections\/[0-9a-f-]{36}$/)
    expect(waiting.find((i) => i.kind === 'advance')?.href).toMatch(/^\/approvals\/advances\/[0-9a-f-]{36}$/)
    // Bảng ứng lương chỉ có khoản đã chi nên yêu cầu đang chờ chưa có liên kết sang bảng.
    expect(waiting.find((i) => i.kind === 'advance')?.recordHref).toBeUndefined()
    expect((await waitingFor(db, approver)).waiting[0].href).toMatch(/^\/approvals\/payments\/[0-9a-f-]{36}$/)

    // Người duyệt có cả quyền Duyệt ứng lương nên thấy yêu cầu ứng đang chờ.
    expect(await kindsOf(approver)).toEqual(['advance', 'payment'])
    expect(await kindsOf(payer)).not.toContain('advance')
    expect(await kindsOf(hr)).toEqual(['advance', 'attendance'])
    expect(await kindsOf(outsider)).toEqual([])
  })

  it('nhân viên thấy yêu cầu sửa chấm công mình đã gửi, kể cả sau khi duyệt, không thấy của người khác', async () => {
    const id = await correction()
    const mine = await waitingFor(db, staff)
    expect(mine.waiting).toHaveLength(1)
    expect(mine.waiting[0]).toMatchObject({ kind: 'attendance', id, action: null, stateLabel: 'Chờ duyệt' })
    expect((await waitingFor(db, outsider)).waiting).toHaveLength(0)

    await approveCorrection(db, hr, id)
    const after = await waitingFor(db, staff)
    expect(after.waiting).toHaveLength(0)
    expect(after.history[0]).toMatchObject({ id, state: 'done', decidedByName: 'Hà' })
    expect((await waitingFor(db, outsider)).history).toHaveLength(0)
  })

  it('đề nghị chi: người duyệt có nút Duyệt, người gửi chỉ xem; duyệt xong là vào Lịch sử, không có việc chi', async () => {
    const { id } = await payment()
    expect((await waitingFor(db, approver)).waiting[0]).toMatchObject({
      id,
      action: 'approve',
      stateLabel: 'Chờ duyệt',
    })
    expect((await waitingFor(db, sender)).waiting[0]).toMatchObject({ id, action: null })

    await approveRequest(db, approver, { id, revision: 1 })
    // Duyệt xong là hết việc của trang này, kể cả với người gửi và người chi.
    for (const who of [sender, payer, approver]) {
      const view = await getApprovals(db, who)
      expect([...view.todo, ...view.sent, ...view.watching]).toHaveLength(0)
      expect(view.history[0]).toMatchObject({
        id,
        state: 'done',
        stateLabel: 'Đã duyệt',
        action: null,
        decidedByName: 'Bình',
        href: `/approvals/payments/${id}`,
      })
    }
  })

  it('người có quyền duyệt tự gửi đơn: không có nút Duyệt mà có lý do bị khoá', async () => {
    const own = { ...sender, permissions: new Set<Permission>(['payments', 'payments_approve']) }
    await payment()
    expect((await waitingFor(db, own)).waiting[0]).toMatchObject({ action: null, blockedReason: OWN_REQUEST_REASON })
    expect((await waitingFor(db, sender)).waiting[0]?.blockedReason).toBeUndefined()
    expect((await waitingFor(db, approver)).waiting[0]?.blockedReason).toBeUndefined()
  })

  it('đề nghị chi bị từ chối vào Lịch sử kèm lý do và người từ chối', async () => {
    const { id } = await payment()
    await returnRequest(db, approver, { id, revision: 1, reason: 'Thiếu báo giá' })
    const { waiting, history } = await waitingFor(db, approver)
    expect(waiting).toHaveLength(0)
    expect(history[0]).toMatchObject({
      id,
      state: 'rejected',
      stateLabel: 'Từ chối',
      reason: 'Thiếu báo giá',
      decidedByName: 'Bình',
    })
    // Người gửi thấy phiếu ở mục Bị từ chối để sửa và gửi lại; người khác thì không.
    const own = await getApprovals(db, sender)
    expect(own.rejected).toMatchObject([{ id, action: 'resubmit' }])
    expect(own.todo).toHaveLength(0)
    expect((await getApprovals(db, approver)).rejected).toHaveLength(0)
  })

  it('sửa chấm công: chờ duyệt rồi vào Lịch sử khi được duyệt', async () => {
    const id = await correction()
    expect((await waitingFor(db, hr)).waiting.find((i) => i.id === id)).toMatchObject({
      kind: 'attendance',
      action: 'approve',
    })
    await approveCorrection(db, hr, id)
    const { waiting, history } = await waitingFor(db, hr)
    expect(waiting.find((i) => i.id === id)).toBeUndefined()
    expect(history.find((i) => i.id === id)).toMatchObject({
      state: 'done',
      stateLabel: 'Đã duyệt',
      decidedByName: 'Hà',
    })
  })

  it('ứng lương nhân sự ghi trực tiếp không qua bước duyệt nên không có ở trang Duyệt', async () => {
    const { id } = await advance()
    const view = await getApprovals(db, hr)
    expect([...view.todo, ...view.sent, ...view.watching, ...view.history].some((i) => i.id === id)).toBe(false)
    await setSalaryAdvanceStatus(db, hr, { id, status: 'paid' })
    expect((await getApprovals(db, hr)).history.some((i) => i.id === id)).toBe(false)
  })

  describe('yêu cầu ứng lương của nhân viên', () => {
    const boss = () => user('Quản trị', [], true)
    const ask = (who: AccessContext = staff) =>
      requestSalaryAdvance(db, who, {
        amount: '2000000',
        paidOn: addDays(todayVN(), 2),
        method: 'transfer',
        reason: 'Việc gia đình',
      })
    const payApprover = () => user('Duyệt ứng', ['payments_approve', 'hr_advance_approve'])

    it('nhân viên chỉ thấy yêu cầu của mình, không có nút; người ngoài không thấy gì', async () => {
      const { id } = await ask()
      const mine = (await waitingFor(db, staff)).waiting.find((i) => i.id === id)
      expect(mine).toMatchObject({ kind: 'advance', stateLabel: 'Chờ duyệt', action: null, amount: 2000000 })
      expect(mine).toMatchObject({ href: `/approvals/advances/${id}`, mine: true, canWithdraw: true })
      expect(mine?.recordHref).toBeUndefined()
      expect((await waitingFor(db, outsider)).waiting).toHaveLength(0)
    })

    it('người duyệt thấy mọi yêu cầu chờ duyệt và có nút Duyệt; quyền Bảng lương thấy nhưng không có nút', async () => {
      const { id } = await ask()
      const reviewer = await payApprover()
      expect((await waitingFor(db, reviewer)).waiting.find((i) => i.id === id)).toMatchObject({ action: 'approve' })
      expect((await waitingFor(db, hr)).waiting.find((i) => i.id === id)).toMatchObject({
        stateLabel: 'Chờ duyệt',
        action: null,
      })
    })

    it('duyệt xong vào Lịch sử của mọi người liên quan; chi sau đó không đổi trạng thái ở đây', async () => {
      const { id } = await ask()
      const reviewer = await payApprover()
      await approveSalaryAdvance(db, reviewer, id)
      const done = { state: 'done', stateLabel: 'Đã duyệt', action: null, decidedByName: 'Duyệt ứng' }
      for (const who of [staff, hr, reviewer]) {
        const view = await getApprovals(db, who)
        expect([...view.todo, ...view.sent, ...view.watching].some((i) => i.id === id)).toBe(false)
        expect(view.history.find((i) => i.id === id)).toMatchObject(done)
      }
      await setSalaryAdvanceStatus(db, hr, { id, status: 'paid' })
      expect((await getApprovals(db, hr)).history.find((i) => i.id === id)).toMatchObject(done)
    })

    it('bị từ chối vào Lịch sử kèm lý do và người từ chối; đã rút thì không hiện', async () => {
      const first = await ask()
      const reviewer = await payApprover()
      await rejectSalaryAdvance(db, reviewer, { id: first.id, reason: 'Vượt hạn mức' })
      expect((await waitingFor(db, staff)).history.find((i) => i.id === first.id)).toMatchObject({
        state: 'rejected',
        reason: 'Vượt hạn mức',
        decidedByName: 'Duyệt ứng',
      })
      const second = await ask()
      await cancelSalaryAdvanceRequest(db, staff, second.id)
      const all = await waitingFor(db, await boss())
      expect([...all.waiting, ...all.history].some((i) => i.id === second.id)).toBe(false)
    })

    it('đề nghị chi có revision để duyệt đúng bản; mục khác có revision null', async () => {
      const { id } = await payment()
      await correction()
      const { waiting } = await waitingFor(db, await boss())
      expect(waiting.find((i) => i.id === id)?.revision).toBe(1)
      expect(waiting.find((i) => i.kind === 'attendance')?.revision).toBeNull()
    })
  })
})
