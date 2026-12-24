import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, NotFoundError } from '@/domain/errors'
import { getApprovals } from '@/modules/approvals'
import { addFinanceCashEntry, getFinanceCash } from '@/modules/cashbook/server/finance-cash/service'
import '@/modules/registrations'
import { payRequest } from '@/modules/payments/server/requests/pay'
import {
  approveRequest,
  createRequest,
  getRequest,
  listRequests,
  updateRequest,
} from '@/modules/payments/server/requests/service'
import { getRequestFormData } from '@/modules/payments/server/requests/sources'
import { createTestDb } from '../helpers/db'

describe('phiếu nội bộ (quyền Tài chính nội bộ)', () => {
  let db: DB,
    a = '',
    line: Record<string, unknown> = {}
  let boss: AccessContext, sender: AccessContext, approver: AccessContext, payer: AccessContext
  let insiderPayer: AccessContext

  async function user(name: string, permissions: Permission[]): Promise<AccessContext> {
    const userId = crypto.randomUUID()
    const email = `${userId}@test.invalid`
    await db.insert(userProfiles).values({ id: userId, email, fullName: name })
    return {
      userId,
      email,
      fullName: name,
      permissions: new Set(permissions),
      facilityIds: new Set([a]),
      facilityCount: 1,
      isAdmin: false,
    }
  }

  beforeEach(async () => {
    db = await createTestDb()
    ;[{ id: a }] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    line = { type: 'manual_other', facilityId: a, title: 'Lương tháng 12', amount: 900_000, payee }
    boss = { ...(await user('Quản trị', [])), isAdmin: true }
    sender = await user('An', ['payments'])
    approver = await user('Bình', ['payments_approve'])
    payer = await user('Chi', ['payments_pay', 'cashbook'])
    insiderPayer = await user('Chi nội bộ', ['payments_pay', 'cashbook', 'finance_internal'])
  })

  const payee = { name: 'Nhân viên A', bankName: 'MB', bankAccount: '0123456789', bankAccountName: 'NGUYEN VAN A' }
  const make = (ctx: AccessContext, internal?: boolean) =>
    createRequest(db, ctx, { lines: [line], ...(internal === undefined ? {} : { internal }) })

  it('chỉ người có quyền Tài chính nội bộ (hoặc quản trị) mới đánh dấu được phiếu nội bộ', async () => {
    await expect(make(sender, true)).rejects.toThrow(ForbiddenError)
    const insider = await user('Lập nội bộ', ['payments', 'finance_internal'])
    const { id } = await make(insider, true)
    expect(((await getRequest(db, boss, id)).data as { internal?: boolean }).internal).toBe(true)
    const adminOne = await make(boss, true)
    expect(adminOne.id).toBeTruthy()
  })

  it('biểu mẫu chỉ cho đánh dấu nội bộ khi có quyền', async () => {
    expect((await getRequestFormData(db, sender)).canInternal).toBe(false)
    const insider = await user('Lập nội bộ', ['payments', 'finance_internal'])
    expect((await getRequestFormData(db, insider)).canInternal).toBe(true)
  })

  it('người chỉ xem phiếu không thấy phiếu nội bộ; người duyệt mặc định thấy và duyệt được', async () => {
    const { id } = await make(boss, true)
    const viewer = await user('Chỉ xem', ['payments_view'])
    expect((await listRequests(db, viewer)).map((r) => r.id)).not.toContain(id)
    await expect(getRequest(db, viewer, id)).rejects.toThrow(NotFoundError)

    expect((await listRequests(db, approver)).map((r) => r.id)).toContain(id)
    expect((await getApprovals(db, approver)).todo.find((i) => i.id === id)).toMatchObject({
      action: 'approve',
      tag: 'Nội bộ',
    })
    await approveRequest(db, approver, { id, revision: 1 })
  })

  it('phiếu thường không đổi: người duyệt vẫn duyệt được', async () => {
    const { id } = await make(sender)
    expect((await listRequests(db, approver)).map((r) => r.id)).toContain(id)
    await approveRequest(db, approver, { id, revision: 1 })
  })

  it('người chi mặc định có Tài chính nội bộ: chi được phiếu nội bộ và sổ quỹ không lộ nội dung', async () => {
    const { id } = await make(boss, true)
    await approveRequest(db, boss, { id, revision: 1 })
    await addFinanceCashEntry(db, insiderPayer, {
      kind: 'topup',
      amount: 5_000_000,
      occurredOn: '2026-12-20',
      note: 'Nạp',
    })
    const pay = { id, revision: 1, paidOn: '2026-12-20', expenseMethod: 'cash' }
    await payRequest(db, payer, pay)
    const notes = (await getFinanceCash(db, payer)).rows.map((r) => r.note)
    expect(notes).toContain('Phiếu nội bộ')
    expect(notes.join(' ')).not.toContain('Lương tháng 12')
    expect(notes.join(' ')).not.toContain('Nhân viên A')
  })

  it('phiếu nội bộ: người lập mất quyền Tài chính nội bộ thì không xem, sửa hay xoá được nữa', async () => {
    const insider = await user('Lập nội bộ', ['payments', 'finance_internal'])
    const { id } = await make(insider, true)
    expect(await getRequest(db, insider, id)).toBeTruthy()
    const demoted: AccessContext = { ...insider, permissions: new Set<Permission>(['payments']) }
    await expect(getRequest(db, demoted, id)).rejects.toThrow(NotFoundError)
    await expect(updateRequest(db, demoted, { id, revision: 1, lines: [line] })).rejects.toThrow(NotFoundError)
    // Không nhắc tới dấu nội bộ khi sửa thì giữ nguyên.
    await updateRequest(db, insider, { id, revision: 1, lines: [line] })
    expect(((await getRequest(db, boss, id)).data as { internal?: boolean }).internal).toBe(true)
  })
})
