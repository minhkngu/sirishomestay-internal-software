import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  expenses,
  facilities,
  paymentRequestEvents,
  paymentRequests,
  rooms,
  userProfiles,
  userFacilities,
  userPermissions,
} from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import '@/modules/registrations'
import { createIncident } from '@/modules/leasing/server/incidents/service'
import { adjustRequestLine } from '@/modules/payments/server/requests/adjust'
import { payRequest } from '@/modules/payments/server/requests/pay'
import { reopenPaidRequest } from '@/modules/payments/server/requests/payout-edit'
import { approveRequest, createRequest, deleteRequest, updateRequest } from '@/modules/payments/server/requests/service'
import type { StorageAdapter } from '@/modules/platform'
import { addFinanceCashEntry, getFinanceCash } from '@/modules/cashbook/server/finance-cash/service'
import type { RequestData } from '@/modules/payments/domain/payment-request'
import { createTestDb } from '../helpers/db'

const storage = { delete: async () => {} } as unknown as StorageAdapter

describe('phiếu thanh toán chỉ có tổng', () => {
  let db: DB, a: string, b: string, roomA: string
  let sender: AccessContext, approver: AccessContext, payer: AccessContext, everyone: AccessContext

  async function user(name: string, permissions: Permission[], facilityIds: string[]): Promise<AccessContext> {
    const userId = crypto.randomUUID()
    const email = `${userId}@test.invalid`
    await db.insert(userProfiles).values({ id: userId, email, fullName: name })
    return {
      userId,
      email,
      fullName: name,
      permissions: new Set(permissions),
      facilityIds: new Set(facilityIds),
      facilityCount: 2,
      isAdmin: false,
    }
  }
  const admin = async () => ({ ...(await user('Quản trị', [], [])), isAdmin: true })

  beforeEach(async () => {
    db = await createTestDb()
    const [fa] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    const [fb] = await db.insert(facilities).values({ code: 'BT', name: 'Bình Thạnh' }).returning()
    a = fa.id
    b = fb.id
    const [room] = await db.insert(rooms).values({ facilityId: a, code: '301' }).returning()
    roomA = room.id
    sender = await user('An', ['payments', 'incidents'], [a])
    approver = await user('Bình', ['payments_approve'], [a, b])
    payer = await user('Chi', ['payments_pay', 'cashbook'], [a, b])
    everyone = await user('Tổng', ['payments', 'payments_approve', 'payments_pay', 'cashbook'], [a, b])
  })

  const payee = { name: 'Anh Năm', bankName: 'MB', bankAccount: '0123456789', bankAccountName: 'NGUYEN VAN NAM' }
  const repair = (over: object = {}) => ({
    type: 'manual_repair',
    facilityId: a,
    title: 'Sửa máy lạnh',
    payee,
    ...over,
  })
  const other = (over: object = {}) => ({ type: 'manual_other', facilityId: null, title: 'Phí tư vấn', payee, ...over })
  const paying = (id: string, over: object = {}) => ({
    id,
    revision: 1,
    paidOn: '2026-12-20',
    expenseMethod: 'transfer',
    ...over,
  })
  const row = async (id: string) => (await db.select().from(paymentRequests).where(eq(paymentRequests.id, id)))[0]
  const dataOf = async (id: string) => (await row(id)).data as RequestData
  const events = async (id: string) =>
    (await db.select().from(paymentRequestEvents).where(eq(paymentRequestEvents.requestId, id))).map((e) => e.action)

  async function incidentLine() {
    // Người lập phiếu phải có tên trong sự cố mới mở được.
    await db.insert(userPermissions).values({ userId: sender.userId, permission: 'incidents' }).onConflictDoNothing()
    await db.insert(userFacilities).values({ userId: sender.userId, facilityId: a }).onConflictDoNothing()
    const incident = await createIncident(db, await admin(), {
      assigneeIds: [sender.userId],
      facilityId: a,
      title: 'Rò nước',
      cost: 100000,
      contactIds: [],
    })
    return { type: 'incident', sourceId: incident.id, payee }
  }

  it('lập phiếu ba sự cố bằng một tổng: amount phiếu bằng tổng, mỗi khoản amount 0', async () => {
    const lines = [await incidentLine(), await incidentLine(), await incidentLine()]
    const { id } = await createRequest(db, sender, { lines, lumpSum: 4_500_000 })
    expect((await row(id)).amount).toBe(4_500_000)
    const data = await dataOf(id)
    expect(data.lumpSum).toBe(4_500_000)
    expect(data.lines.map((l) => l.amount)).toEqual([0, 0, 0])
  })

  it('từ chối khi có tổng mà một khoản mang tiền', async () => {
    await expect(createRequest(db, sender, { lines: [repair({ amount: 100_000 })], lumpSum: 500_000 })).rejects.toThrow(
      ValidationError,
    )
  })

  it.each([
    ['Mua hàng', { type: 'purchase', sourceId: crypto.randomUUID(), purchaseKind: 'payment', payee }],
    ['Hoàn ứng', { type: 'advance', sourceId: crypto.randomUUID(), payee }],
    [
      'Hoàn tiền khách',
      { type: 'manual_refund', facilityId: undefined, title: 'Hoàn', refundKind: 'overpaid', note: 'x', payee },
    ],
  ])('từ chối khi có tổng với khoản %s', async (_name, item) => {
    await expect(createRequest(db, sender, { lines: [item], lumpSum: 500_000 })).rejects.toThrow(ValidationError)
  })

  it('khoản Khác không cơ sở: người xem tất cả toà lập được, người một cơ sở bị từ chối', async () => {
    const { id } = await createRequest(db, everyone, { lines: [other()], lumpSum: 700_000 })
    expect((await row(id)).facilityId).toBeNull()
    await expect(createRequest(db, sender, { lines: [other()], lumpSum: 700_000 })).rejects.toThrow(ForbiddenError)
  })

  it('khoản nhập tay loại khác vẫn phải chọn cơ sở khi không phải khoản Khác', async () => {
    await expect(createRequest(db, everyone, { lines: [repair({ facilityId: null })] })).rejects.toThrow(
      'Khoản nhập tay cần chọn cơ sở',
    )
  })

  it('chi phiếu chỉ tổng ghi đúng một dòng Thu chi: số tiền bằng tổng, cơ sở chung của các khoản, nội dung có mã phiếu', async () => {
    const { id } = await createRequest(db, sender, {
      lines: [repair({ title: 'Máy lạnh P301', roomId: undefined }), repair({ title: 'Cửa P302' })],
      lumpSum: 1_900_000,
    })
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    const rows = await db.select().from(expenses)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ amount: 1_900_000, facilityId: a, category: 'repair', payee: 'Anh Năm' })
    expect(rows[0].note).toContain((await row(id)).code)
    expect(rows[0].note).toContain('Máy lạnh P301')
    expect(rows[0].note).toContain('Cửa P302')
  })

  it('khoản ở nhiều cơ sở hoặc không cơ sở thì dòng Thu chi là Chung', async () => {
    const { id } = await createRequest(db, everyone, {
      lines: [repair({ facilityId: a }), repair({ facilityId: b, title: 'Cửa' })],
      lumpSum: 2_000_000,
    })
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    const noFacility = await createRequest(db, everyone, { lines: [other()], lumpSum: 300_000 })
    await approveRequest(db, approver, { id: noFacility.id, revision: 1 })
    await payRequest(db, payer, paying(noFacility.id))
    const rows = await db.select().from(expenses)
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.facilityId === null)).toBe(true)
  })

  it('chi tiền mặt trừ sổ tiền mặt đúng một lần theo tổng', async () => {
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 5_000_000, occurredOn: '2026-12-01', note: '' })
    const { id } = await createRequest(db, sender, { lines: [repair(), repair({ title: 'Cửa' })], lumpSum: 1_200_000 })
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id, { expenseMethod: 'cash' }))
    expect((await getFinanceCash(db, await admin())).balance).toBe(5_000_000 - 1_200_000)
  })

  it('sự cố vẫn bị giữ sau khi chi: không lập phiếu thứ hai cho cùng sự cố', async () => {
    const line = await incidentLine()
    const { id } = await createRequest(db, sender, { lines: [line], lumpSum: 800_000 })
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    await expect(createRequest(db, sender, { lines: [line], lumpSum: 800_000 })).rejects.toThrow(ValidationError)
  })

  it('chỉnh tổng khi chờ duyệt cần lý do, tăng revision, ghi lumpAdjustment và amount phiếu', async () => {
    const { id } = await createRequest(db, sender, { lines: [repair()], lumpSum: 5_000_000 })
    const change = { id, revision: 1, amount: 4_500_000, reason: 'Thợ giảm giá' }
    await expect(adjustRequestLine(db, sender, change)).rejects.toThrow(ForbiddenError)
    await expect(adjustRequestLine(db, approver, { ...change, reason: ' ' })).rejects.toThrow('Nhập lý do điều chỉnh')
    await adjustRequestLine(db, approver, change)
    const after = await row(id)
    expect(after.revision).toBe(2)
    expect(after.amount).toBe(4_500_000)
    expect((await dataOf(id)).lumpSum).toBe(4_500_000)
    expect((await dataOf(id)).lumpAdjustment).toMatchObject({ from: 5_000_000, reason: 'Thợ giảm giá', byName: 'Bình' })
    expect(await events(id)).toContain('adjusted')
  })

  it('chỉnh tổng về đúng giá cũ thì bỏ điều chỉnh', async () => {
    const { id } = await createRequest(db, sender, { lines: [repair()], lumpSum: 5_000_000 })
    await adjustRequestLine(db, approver, { id, revision: 1, amount: 4_000_000, reason: 'Giảm' })
    await adjustRequestLine(db, approver, { id, revision: 2, amount: 5_000_000, reason: 'Về giá cũ' })
    expect((await dataOf(id)).lumpSum).toBe(5_000_000)
    expect((await dataOf(id)).lumpAdjustment ?? null).toBeNull()
  })

  it('không chỉnh tổng khi số không đổi', async () => {
    const { id } = await createRequest(db, sender, { lines: [repair()], lumpSum: 5_000_000 })
    await expect(adjustRequestLine(db, approver, { id, revision: 1, amount: 5_000_000, reason: 'x' })).rejects.toThrow(
      'Số tiền chưa thay đổi',
    )
  })

  it('sửa phiếu giữ tổng cũ thì giữ lần điều chỉnh', async () => {
    const { id } = await createRequest(db, sender, { lines: [repair()], lumpSum: 5_000_000 })
    await adjustRequestLine(db, approver, { id, revision: 1, amount: 4_500_000, reason: 'Thợ giảm giá' })
    await updateRequest(db, sender, {
      id,
      revision: 2,
      lines: [repair({ title: 'Sửa máy lạnh P301' })],
      lumpSum: 4_500_000,
    })
    expect((await dataOf(id)).lumpAdjustment).toMatchObject({ from: 5_000_000, reason: 'Thợ giảm giá' })
  })

  it('xoá phiếu đã chi (hoàn) gỡ đúng một dòng Thu chi, kể cả dòng Chung, và hoàn tiền mặt', async () => {
    const boss = await admin()
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 3_000_000, occurredOn: '2026-12-01', note: '' })
    const { id } = await createRequest(db, everyone, {
      lines: [other(), other({ title: 'Phí khác' })],
      lumpSum: 900_000,
    })
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id, { expenseMethod: 'cash' }))
    expect(await db.select().from(expenses)).toHaveLength(1)
    await deleteRequest(db, boss, storage, id, true)
    expect(await db.select().from(expenses)).toHaveLength(0)
    expect((await getFinanceCash(db, boss)).balance).toBe(3_000_000)
  })

  it('mở lại phiếu chỉ tổng đã chi về Chờ chi', async () => {
    const boss = await admin()
    const { id } = await createRequest(db, sender, { lines: [repair()], lumpSum: 600_000 })
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    await reopenPaidRequest(db, boss, id)
    expect((await row(id)).status).toBe('approved')
    expect(await db.select().from(expenses)).toHaveLength(0)
  })

  it('phiếu cũ không có lumpSum chạy như trước', async () => {
    const { id } = await createRequest(db, sender, { lines: [repair({ amount: 850_000, roomId: roomA })] })
    expect((await dataOf(id)).lumpSum).toBeUndefined()
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    const rows = await db.select().from(expenses)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ amount: 850_000, facilityId: a })
  })
})
