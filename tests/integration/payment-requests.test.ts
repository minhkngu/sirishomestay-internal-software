import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  auditLogs,
  expenses,
  facilities,
  files,
  paymentRequestEvents,
  paymentRequests,
  purchaseEvents,
  purchases,
  rooms,
  shortTermCashTransactions,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { createAssetCategory, createAssetModel } from '@/modules/assets'
import { createContact } from '@/modules/contacts'
import '@/modules/registrations'
import { sourceHref } from '@/modules/payments/domain/payment-request'
import { saveEmployee } from '@/modules/hr'
import { createIncident, getIncidentPeek, listIncidentPayments } from '@/modules/leasing/server/incidents/service'
import { adjustRequestLine } from '@/modules/payments/server/requests/adjust'
import { getRequestLineDetails } from '@/modules/payments/server/requests/line-details'
import { payRequest } from '@/modules/payments/server/requests/pay'
import { changePaidRequestMethodToTransfer, reopenPaidRequest } from '@/modules/payments/server/requests/payout-edit'
import { resendRequest } from '@/modules/payments/server/requests/resend'
import {
  approveRequest,
  approveSavedDirectly,
  createRequest,
  deleteRequest,
  getRequest,
  listRequests,
  returnRequest,
  updateRequest,
} from '@/modules/payments/server/requests/service'
import { getRequestFormData } from '@/modules/payments/server/requests/sources'
import { createJob, logJobDone } from '@/modules/maintenance/server/jobs/service'
import type { StorageAdapter } from '@/modules/platform'
import { createPurchase, getPurchaseDetail, spendOnPurchase } from '@/modules/purchasing'
import { addFinanceCashEntry, getFinanceCash } from '@/modules/cashbook/server/finance-cash/service'
import { createTestDb } from '../helpers/db'

const storage = { delete: async () => {} } as unknown as StorageAdapter

describe('yêu cầu thanh toán', () => {
  let db: DB, facilityId: string
  let sender: AccessContext, approver: AccessContext, payer: AccessContext

  async function user(name: string, permissions: Permission[]): Promise<AccessContext> {
    const userId = crypto.randomUUID()
    const email = `${userId}@test.invalid`
    await db.insert(userProfiles).values({ id: userId, email, fullName: name })
    return {
      userId,
      email,
      fullName: name,
      permissions: new Set(permissions),
      facilityIds: new Set([facilityId]),
      isAdmin: false,
    }
  }

  beforeEach(async () => {
    db = await createTestDb()
    const [facility] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    facilityId = facility.id
    sender = await user('An', ['payments'])
    approver = await user('Bình', ['payments_approve'])
    payer = await user('Chi', ['payments_pay', 'cashbook'])
  })

  const payee = { name: 'Anh Năm', bankName: 'MB', bankAccount: '0123456789', bankAccountName: 'NGUYEN VAN NAM' }
  const line = (over: object = {}) => ({
    type: 'manual_repair',
    facilityId,
    title: 'Sửa máy lạnh',
    amount: 850000,
    payee,
    ...over,
  })
  const repair = () => ({ lines: [line()] })
  const paying = (id: string) => ({ id, revision: 1, paidOn: '2026-11-20', expenseMethod: 'transfer' })
  const statusOf = async (id: string) => (await db.select().from(paymentRequests).where(eq(paymentRequests.id, id)))[0]
  const admin = async () => ({ ...(await user('Quản trị', [])), isAdmin: true })
  const advanceOf = async (userId: string) =>
    (
      await db
        .insert(shortTermCashTransactions)
        .values({
          kind: 'staff_advance',
          amount: 200000,
          occurredOn: '2026-11-01',
          facilityId,
          advancedByUserId: userId,
          recordedBy: userId,
        })
        .returning()
    )[0]

  it('duyệt rồi chi: ghi một khoản chi vào Thu chi, không chi được lần hai', async () => {
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    await expect(payRequest(db, payer, paying(id))).rejects.toThrow(ValidationError)
    const rows = await db.select().from(expenses)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ category: 'repair', amount: 850000, method: 'transfer', payee: 'Anh Năm' })
    expect((await statusOf(id)).status).toBe('paid')
  })

  it('từ chối bắt buộc lý do, người gửi sửa rồi gửi lại', async () => {
    const { id } = await createRequest(db, sender, repair())
    await expect(returnRequest(db, approver, { id, revision: 1, reason: '  ' })).rejects.toThrow('Nhập lý do từ chối')
    await returnRequest(db, approver, { id, revision: 1, reason: 'Thiếu báo giá' })
    expect(await statusOf(id)).toMatchObject({ status: 'returned', returnReason: 'Thiếu báo giá' })
    await updateRequest(db, sender, { lines: [line({ amount: 900000 })], id, revision: 1 })
    expect(await statusOf(id)).toMatchObject({ status: 'pending', revision: 2, returnReason: '', amount: 900000 })
    // Người duyệt còn mở bản cũ thì không duyệt được.
    await expect(approveRequest(db, approver, { id, revision: 1 })).rejects.toThrow(ValidationError)
  })

  it('không tự duyệt phiếu mình gửi', async () => {
    const both = await user('Dũng', ['payments', 'payments_approve'])
    const { id } = await createRequest(db, both, repair())
    await expect(approveRequest(db, both, { id, revision: 1 })).rejects.toThrow(ForbiddenError)
  })

  it('phiếu đã duyệt: người thường không sửa được; người lập xoá được phiếu mình; quản trị viên sửa, từ chối được', async () => {
    const boss = await admin()
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    for (const who of [sender, approver, payer]) {
      await expect(updateRequest(db, who, { ...repair(), id, revision: 1 })).rejects.toThrow(ForbiddenError)
    }
    for (const who of [approver, payer])
      await expect(deleteRequest(db, who, storage, id)).rejects.toThrow('Chỉ người gửi xoá được')
    for (const who of [payer, approver])
      await expect(returnRequest(db, who, { id, revision: 1, reason: 'Sai số tiền' })).rejects.toThrow()
    const [mine] = await listRequests(db, sender)
    expect(mine.allowed).toMatchObject({ edit: false, remove: true, reject: false })
    const [seen] = await listRequests(db, payer)
    expect(seen.allowed).toMatchObject({ pay: true, edit: false, remove: false, reject: false })
    expect((await listRequests(db, boss))[0].allowed).toMatchObject({ edit: true, remove: true, reject: true })

    // Quản trị viên sửa: phiếu về chờ duyệt, mất lần duyệt cũ.
    await updateRequest(db, boss, { lines: [line({ amount: 900000 })], id, revision: 1 })
    expect(await statusOf(id)).toMatchObject({ status: 'pending', revision: 2, amount: 900000, approvedBy: null })
    const events = await db.select().from(paymentRequestEvents)
    expect(events.find((e) => e.action === 'updated')?.note).toContain('Sửa phiếu đã duyệt')
    await expect(approveRequest(db, approver, { id, revision: 1 })).rejects.toThrow(ValidationError)
    await expect(payRequest(db, payer, paying(id))).rejects.toThrow()

    // Duyệt lại, quản trị viên từ chối được rồi xoá.
    await approveRequest(db, approver, { id, revision: 2 })
    await returnRequest(db, boss, { id, revision: 2, reason: 'Xem lại giá' })
    expect(await statusOf(id)).toMatchObject({ status: 'returned', returnReason: 'Xem lại giá' })
    await deleteRequest(db, boss, storage, id)
    expect(await statusOf(id)).toBeUndefined()
  })

  it('người chi thiếu quyền Thu chi thì phiếu giữ nguyên Chờ chi', async () => {
    const noCashbook = await user('Em', ['payments_pay'])
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    await expect(payRequest(db, noCashbook, paying(id))).rejects.toThrow(ForbiddenError)
    expect((await statusOf(id)).status).toBe('approved')
    expect(await db.select().from(expenses)).toHaveLength(0)
  })

  it('xoá phiếu đã duyệt chưa chi: người gửi xoá được, khoản nguồn lập lại được', async () => {
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    await deleteRequest(db, sender, storage, id)
    expect(await statusOf(id)).toBeUndefined()
  })

  it('xoá phiếu đã chi: người có quyền Tài chính nội bộ xoá được, không cần quyền Chi tiền', async () => {
    const keeper = await user('Giữ sổ', ['payments_view', 'finance_internal'])
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    await deleteRequest(db, keeper, storage, id, true)
    expect(await statusOf(id)).toBeUndefined()
    expect(await db.select().from(expenses)).toHaveLength(0)
  })

  it('xoá phiếu: người gửi xoá được phiếu của mình khi chưa chi, người khác thì không; đã chi người gửi không xoá được', async () => {
    const first = await createRequest(db, sender, repair())
    await expect(deleteRequest(db, approver, storage, first.id)).rejects.toThrow(ForbiddenError)
    await deleteRequest(db, sender, storage, first.id)
    expect(await statusOf(first.id)).toBeUndefined()

    const second = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id: second.id, revision: 1 })
    await payRequest(db, payer, paying(second.id))
    await expect(deleteRequest(db, sender, storage, second.id)).rejects.toThrow(ForbiddenError)
    await expect(deleteRequest(db, payer, storage, second.id)).rejects.toThrow('Tài chính nội bộ')
    await deleteRequest(db, await admin(), storage, second.id)
    expect(await statusOf(second.id)).toBeUndefined()
    expect(await db.select().from(expenses)).toHaveLength(0)
  })

  const paidWithCash = async (boss: AccessContext) => {
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 2_000_000, occurredOn: '2026-11-19', note: '' })
    const { incidentLine, purchaseLine, advanceLine, cash, purchaseId } = await threeSources(boss)
    const ids: string[] = []
    for (const item of [incidentLine, purchaseLine, advanceLine]) {
      const { id } = await createRequest(db, boss, { lines: [item] })
      await approveRequest(db, approver, { id, revision: 1 })
      await payRequest(db, boss, { ...paying(id), expenseMethod: 'cash', sourceMethod: 'cash' })
      ids.push(id)
    }
    return { ids, incidentLine, cash, purchaseId }
  }

  it('xoá phiếu đã chi, chọn hoàn: gỡ Thu chi, thanh toán lô mua hàng, hoàn ứng và hoàn tiền mặt về sổ', async () => {
    const boss = await admin()
    const { ids, cash, purchaseId } = await paidWithCash(boss)
    expect((await getFinanceCash(db, boss)).balance).toBe(2_000_000 - 300_000 - 400_000 - 200_000)

    for (const id of ids) await deleteRequest(db, boss, storage, id, true)

    for (const id of ids) expect(await statusOf(id)).toBeUndefined()
    expect(await db.select().from(expenses)).toHaveLength(0)
    expect((await db.select().from(purchaseEvents)).filter((e) => e.type === 'deposit')).toHaveLength(0)
    const [row] = await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, cash.id))
    expect(row.reimbursedAt).toBeNull()
    expect((await getFinanceCash(db, boss)).balance).toBe(2_000_000)
    // Lô mua hàng và khoản ứng lại lập phiếu được.
    await createRequest(db, boss, {
      lines: [{ type: 'purchase', sourceId: purchaseId, amount: 400_000, purchaseKind: 'deposit', payee }],
    })
  })

  it('xoá phiếu đã chi, chọn giữ nguyên: chỉ xoá phiếu, mọi khoản đã ghi còn nguyên; dòng sổ đánh dấu phiếu đã xoá', async () => {
    const boss = await admin()
    const { ids, incidentLine, cash } = await paidWithCash(boss)

    for (const id of ids) await deleteRequest(db, boss, storage, id, false)

    const book = await getFinanceCash(db, boss)
    expect(book.balance).toBe(2_000_000 - 900_000)
    expect(book.rows.filter((r) => r.kind === 'payment')).toHaveLength(3)
    expect(book.rows.filter((r) => r.kind === 'payment').every((r) => r.note.startsWith('Phiếu đã xoá'))).toBe(true)
    expect(await db.select().from(expenses)).toHaveLength(1)
    expect((await db.select().from(purchaseEvents)).filter((e) => e.type === 'deposit')).toHaveLength(1)
    const [advance] = await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, cash.id))
    expect(advance.reimbursedAt).not.toBeNull()
    // Sự cố chi được nhiều lần.
    await createRequest(db, boss, { lines: [incidentLine] })
  })

  it('mỗi khoản phải có người nhận; đợt phải có ít nhất một khoản', async () => {
    await expect(createRequest(db, sender, { lines: [line({ payee: { name: ' ' } })] })).rejects.toThrow(
      'nhập tên người nhận tiền',
    )
    await expect(createRequest(db, sender, { lines: [] })).rejects.toThrow('Chọn ít nhất một khoản')
  })

  it('đợt nhiều cơ sở: người duyệt phải có quyền ở mọi cơ sở', async () => {
    const [other] = await db.insert(facilities).values({ code: 'Q2', name: 'Quận 2' }).returning()
    const boss = await admin()
    const { id } = await createRequest(db, boss, { lines: [line(), line({ facilityId: other.id })] })
    expect(await statusOf(id)).toMatchObject({ facilityId: null, amount: 1700000 })
    expect(await listRequests(db, approver)).toHaveLength(0)
    await expect(approveRequest(db, approver, { id, revision: 1 })).rejects.toThrow(NotFoundError)
    const wide = { ...approver, facilityIds: new Set([facilityId, other.id]) }
    await approveRequest(db, wide, { id, revision: 1 })
  })

  it('người chỉ xem thấy số tài khoản bị che; nhật ký cũng không giữ số đầy đủ', async () => {
    const viewer = await user('Giang', ['payments_view'])
    const { id } = await createRequest(db, sender, repair())
    expect((await getRequest(db, viewer, id)).data.lines[0].payee.bankAccount).toBe('••••6789')
    expect((await listRequests(db, viewer))[0].data.lines[0].payee.bankAccount).toBe('••••6789')
    expect((await getRequest(db, approver, id)).data.lines[0].payee.bankAccount).toBe('0123456789')
    expect(JSON.stringify(await db.select().from(auditLogs))).not.toContain('0123456789')
  })

  it('nhân viên đề nghị hoàn ứng cho chính mình: người nhận và tài khoản lấy từ hồ sơ', async () => {
    const worker = await user('Hà', [])
    const manager = await user('Khoa', ['hr', 'hr_payroll'])
    await saveEmployee(db, manager, {
      fullName: 'Hà',
      group: 'customer_service',
      startDate: '2026-01-01',
      userProfileId: worker.userId,
      bankName: 'ACB',
      bankAccount: '999888777',
    })
    const cash = await advanceOf(worker.userId)
    const form = await getRequestFormData(db, worker)
    expect(form.advances[0].payee).toMatchObject({ name: 'Hà', bankAccount: '999888777' })
    const { id } = await createRequest(db, worker, {
      lines: [
        { type: 'advance', sourceId: cash.id },
        { type: 'manual_advance', facilityId, title: 'Mua bóng đèn', amount: 50000, payee: { ...payee, name: 'Hà' } },
      ],
    })
    const saved = (await getRequest(db, worker, id)).data.lines
    expect(saved.map((l) => l.payee.name)).toEqual(['Hà', 'Hà'])
    expect(saved.map((l) => l.payee.bankAccount)).toEqual(['999888777', '999888777'])
  })

  it('một khoản ứng chỉ nằm trong một phiếu; hoàn rồi thì không duyệt được nữa', async () => {
    const cash = await advanceOf(sender.userId)
    const boss = await admin()
    const input = { lines: [{ type: 'advance', sourceId: cash.id }] }
    const { id } = await createRequest(db, boss, input)
    await expect(createRequest(db, boss, input)).rejects.toThrow('đã nằm trong một phiếu khác')
    await db
      .update(shortTermCashTransactions)
      .set({ reimbursedAt: new Date() })
      .where(eq(shortTermCashTransactions.id, cash.id))
    await expect(approveRequest(db, approver, { id, revision: 1 })).rejects.toThrow(ValidationError)
  })

  /** Một sự cố, một lô mua hàng và một khoản ứng, mỗi thứ sẽ vào một phiếu riêng. */
  async function threeSources(boss: AccessContext) {
    const contact = await createContact(db, boss, {
      name: 'An',
      phone: '0900000000',
      group: 'plumber',
      bankName: 'VCB',
      bankAccount: '111222333',
    })
    // Chỉ người có tên mới mở được sự cố khi lập phiếu; người thực hiện phải là tài khoản chọn được.
    await db.update(userProfiles).set({ isAdmin: true }).where(eq(userProfiles.id, boss.userId))
    const incident = await createIncident(db, boss, {
      assigneeIds: [boss.userId],
      facilityId,
      title: 'Rò nước',
      cost: 300000,
      contactIds: [contact.id],
    })
    const category = await createAssetCategory(db, boss, { name: 'Máy lạnh', group: 'asset', codePrefix: 'ML' })
    const model = await createAssetModel(db, boss, { categoryId: category.id, name: 'Máy lạnh 1HP' })
    const { purchaseId } = await createPurchase(db, boss, { modelId: model.id, facilityId, quantity: 1 })
    const cash = await advanceOf(sender.userId)

    const form = await getRequestFormData(db, boss)
    expect(form.incidents[0]).toMatchObject({ amount: 300000, payee: { name: 'An' } })
    expect(form.incidents[0].payee.bankAccount).toBe('111222333')

    const incidentLine = {
      type: 'incident',
      sourceId: incident.id,
      amount: 300000,
      payee: form.incidents[0].payee,
    }
    const purchaseLine = { type: 'purchase', sourceId: purchaseId, amount: 400000, purchaseKind: 'deposit', payee }
    const advanceLine = { type: 'advance', sourceId: cash.id }
    return { incidentLine, purchaseLine, advanceLine, cash, purchaseId }
  }

  it('mỗi dòng có nguồn mở đúng bản ghi, báo thiếu quyền hoặc nguồn đã bị xoá', async () => {
    const boss = await admin()
    const { incidentLine, purchaseLine, advanceLine, cash, purchaseId } = await threeSources(boss)
    const { id } = await createRequest(db, boss, { lines: [incidentLine] })
    const [first] = (await getRequest(db, boss, id)).data.lines
    expect(sourceHref(first!)).toBe(`/incidents/${incidentLine.sourceId}`)
    expect(first!.sourceState).toBe('ok')
    expect(sourceHref({ type: 'purchase', sourceId: purchaseId })).toBe(`/purchasing?open=${purchaseId}`)
    expect(sourceHref({ type: 'maintenance', sourceId: 'x' })).toBe('/maintenance?log=x')
    expect(sourceHref({ type: 'advance', sourceId: cash.id })).toBe(`/short-term-cash?month=all&focus=${cash.id}`)

    const owner = await user('Chủ phiếu', ['payments'])
    const other = await createRequest(db, boss, { lines: [advanceLine] })
    const seen = await getRequest(db, { ...owner, permissions: new Set(['payments_approve']) }, other.id)
    expect(seen.data.lines[0]!.sourceState).toBe('no_access')

    await db.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, cash.id))
    expect((await getRequest(db, boss, other.id)).data.lines[0]!.sourceState).toBe('missing')
    void purchaseLine
  })

  it('chi bằng tiền mặt trừ sổ tiền mặt tài chính; chuyển khoản thì không', async () => {
    const boss = await admin()
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 1_000_000, occurredOn: '2026-11-19', note: '' })
    const approvedRepair = async () => {
      const { id } = await createRequest(db, sender, repair())
      await approveRequest(db, approver, { id, revision: 1 })
      return id
    }
    await payRequest(db, payer, paying(await approvedRepair()))
    expect((await getFinanceCash(db, payer)).balance).toBe(1_000_000)
    const cashId = await approvedRepair()
    await payRequest(db, payer, { ...paying(cashId), expenseMethod: 'cash' })
    const book = await getFinanceCash(db, boss)
    expect(book.balance).toBe(150_000)
    expect(book.rows[0]).toMatchObject({ kind: 'payment', amount: 850_000, requestId: cashId, requestCode: 'YC-0002' })
    expect(await db.select().from(expenses)).toHaveLength(2)
  })

  it('chi tiền mặt khi sổ không đủ thì từ chối cả phiếu, không ghi Thu chi', async () => {
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 500_000, occurredOn: '2026-11-19', note: '' })
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    await expect(payRequest(db, payer, { ...paying(id), expenseMethod: 'cash' })).rejects.toThrow(
      /Sổ tiền mặt không đủ: còn 500.000/,
    )
    expect((await statusOf(id)).status).toBe('approved')
    expect(await db.select().from(expenses)).toHaveLength(0)
    expect((await getFinanceCash(db, payer)).balance).toBe(500_000)
  })

  it('mỗi loại một phiếu: chi ghi đúng từng nơi', async () => {
    const boss = await admin()
    const { incidentLine, purchaseLine, advanceLine, cash, purchaseId } = await threeSources(boss)
    const approved = async (line: object) => {
      const { id } = await createRequest(db, boss, { lines: [line] })
      await approveRequest(db, boss, { id, revision: 1 })
      return id
    }
    await payRequest(db, boss, paying(await approved(incidentLine)))
    const purchase = await approved(purchaseLine)
    await expect(payRequest(db, boss, paying(purchase))).rejects.toThrow('Chọn nguồn tiền')
    await payRequest(db, boss, { ...paying(purchase), sourceMethod: 'external' })
    await payRequest(db, boss, { ...paying(await approved(advanceLine)), sourceMethod: 'external' })

    const spent = await db.select().from(expenses)
    expect(spent).toHaveLength(1)
    expect(spent[0]).toMatchObject({ amount: 300000, payee: 'An' })
    expect((await db.select().from(purchaseEvents)).filter((e) => e.type === 'deposit')).toHaveLength(1)
    const [row] = await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, cash.id))
    expect(row.reimbursedAt).not.toBeNull()

    // Sự cố và lô mua hàng còn chi tiếp được; mỗi lần chi vào lịch sử sự cố.
    await payRequest(db, boss, paying(await approved(incidentLine)))
    const history = await listIncidentPayments(db, boss, String(incidentLine.sourceId))
    expect(history.map((p) => p.amount)).toEqual([300000, 300000])
    expect(history[0].paidBy).toMatch(/^Đề nghị chi YC-/)
    await createRequest(db, boss, { lines: [{ type: 'purchase', sourceId: purchaseId, amount: 100000, payee }] })
  })

  it('sự cố đã có nhân viên ứng vẫn lập phiếu và duyệt được', async () => {
    const boss = await admin()
    const { incidentLine } = await threeSources(boss)
    const cash = await advanceOf(sender.userId)
    await db
      .update(shortTermCashTransactions)
      .set({ incidentId: incidentLine.sourceId })
      .where(eq(shortTermCashTransactions.id, cash.id))

    expect((await getRequestFormData(db, boss)).incidents).toHaveLength(1)
    const { id } = await createRequest(db, boss, { lines: [incidentLine] })
    await approveRequest(db, boss, { id, revision: 1 })
  })

  it('lô hàng được nhân viên trả sau khi lập phiếu thì không chi vượt', async () => {
    const boss = await admin()
    const { purchaseLine, purchaseId } = await threeSources(boss)
    await db.update(purchases).set({ expectedPrice: 1_000_000 }).where(eq(purchases.id, purchaseId))
    const { id } = await createRequest(db, boss, {
      lines: [{ ...purchaseLine, amount: 1_000_000, purchaseKind: 'payment' }],
    })
    await spendOnPurchase(db, boss, {
      purchaseId,
      purchaseKind: 'payment',
      amount: 600_000,
      occurredOn: '2026-11-19',
      advancedByUserId: sender.userId,
    })
    await expect(approveRequest(db, boss, { id, revision: 1 })).rejects.toThrow('đã được trả bớt')
    const detail = await getPurchaseDetail(db, boss, purchaseId)
    expect(detail.item.summary.remaining).toBe(400_000)
    expect(detail.events.find((e) => e.type === 'payment')?.advance).toEqual({ name: 'An', reimbursed: false })
  })

  it('gửi duyệt lại: tin đã tới thì cách nhau 12 tiếng; gửi không tới đâu thì không tính', async () => {
    const { id } = await createRequest(db, sender, repair())
    const resent = async () =>
      (await db.select().from(paymentRequestEvents)).filter((e) => e.action === 'resent').length
    // Chưa có quy tắc Telegram: không gửi được và không ghi lần gửi.
    await expect(resendRequest(db, sender, { id })).rejects.toThrow('Chưa gửi được')
    expect(await resent()).toBe(0)

    await db
      .update(paymentRequests)
      .set({ telegramMessages: [{ chatId: '-1', messageId: 1 }] })
      .where(eq(paymentRequests.id, id))
    await expect(resendRequest(db, sender, { id })).rejects.toThrow('cách nhau 12 tiếng')
    expect((await getRequest(db, sender, id)).resendAt).not.toBeNull()

    await db
      .update(paymentRequestEvents)
      .set({ createdAt: new Date(Date.now() - 13 * 3_600_000) })
      .where(eq(paymentRequestEvents.requestId, id))
    expect((await getRequest(db, sender, id)).resendAt).toBeNull()
    expect((await listRequests(db, sender))[0].resend).toEqual({ availableAt: null })
    expect((await listRequests(db, approver))[0].resend).toBeNull()
    await expect(resendRequest(db, approver, { id })).rejects.toThrow(ForbiddenError)

    await approveRequest(db, approver, { id, revision: 1 })
    await expect(resendRequest(db, sender, { id })).rejects.toThrow('đang chờ duyệt')
  })

  it('một khoản lỗi lúc chi thì cả đợt không ghi gì', async () => {
    const boss = await admin()
    const cash = await advanceOf(sender.userId)
    const manual = {
      type: 'manual_advance',
      facilityId,
      title: 'Mua bóng đèn',
      amount: 50000,
      payee: { ...payee, name: 'An' },
    }
    const { id } = await createRequest(db, boss, { lines: [manual, { type: 'advance', sourceId: cash.id }] })
    await approveRequest(db, boss, { id, revision: 1 })
    await db
      .update(shortTermCashTransactions)
      .set({ reimbursedAt: new Date() })
      .where(eq(shortTermCashTransactions.id, cash.id))
    await expect(payRequest(db, boss, { ...paying(id), sourceMethod: 'external' })).rejects.toThrow('Hoàn ứng:')
    expect(await db.select().from(expenses)).toHaveLength(0)
    expect((await statusOf(id)).status).toBe('approved')
  })

  it('chỉ người duyệt chỉnh giá lúc chờ duyệt, phải có lý do; ghi lịch sử', async () => {
    const { id } = await createRequest(db, sender, repair())
    const change = { id, revision: 1, index: 0, amount: 800000, reason: 'Thợ giảm công' }
    await expect(adjustRequestLine(db, sender, change)).rejects.toThrow(ForbiddenError)
    await expect(adjustRequestLine(db, approver, { ...change, reason: ' ' })).rejects.toThrow('Nhập lý do điều chỉnh')
    await adjustRequestLine(db, approver, change)
    expect(await statusOf(id)).toMatchObject({ status: 'pending', revision: 2, amount: 800000 })
    // Người còn mở bản cũ không duyệt được theo số cũ.
    await expect(approveRequest(db, approver, { id, revision: 1 })).rejects.toThrow(ValidationError)

    await approveRequest(db, approver, { id, revision: 2 })
    await expect(adjustRequestLine(db, approver, { ...change, revision: 2 })).rejects.toThrow(ForbiddenError)
    // Duyệt xong người chi cũng không chỉnh giá được nữa.
    await expect(adjustRequestLine(db, payer, { ...change, revision: 2, amount: 780000 })).rejects.toThrow(
      ForbiddenError,
    )
    const found = await getRequest(db, sender, id)
    expect(found.status).toBe('approved')
    expect(found.data.lines[0].adjustment).toMatchObject({ from: 850000, reason: 'Thợ giảm công' })
    expect(found.events.filter((e) => e.action === 'adjusted')).toHaveLength(1)

    await payRequest(db, payer, { ...paying(id), revision: 2 })
    expect((await db.select().from(expenses))[0].amount).toBe(800000)
  })

  it('người lập đổi giá khác giá khoản gốc phải nhập lý do; sửa lại phiếu vẫn giữ giá cũ', async () => {
    const boss = await admin()
    const { incidentLine } = await threeSources(boss)
    const cheaper = { ...incidentLine, amount: 250000 }
    await expect(createRequest(db, boss, { lines: [cheaper] })).rejects.toThrow('nhập lý do điều chỉnh giá')
    const { id } = await createRequest(db, boss, { lines: [{ ...cheaper, reason: 'Thợ giảm công' }] })
    await updateRequest(db, boss, { id, revision: 1, lines: [cheaper] })
    expect((await statusOf(id)).data).toMatchObject({
      lines: [{ amount: 250000, adjustment: { from: 300000, reason: 'Thợ giảm công' } }],
    })
  })

  it('mỗi phiếu chỉ một người nhận', async () => {
    const two = { lines: [line(), line({ payee: { name: 'Chị Hoa' } })] }
    await expect(createRequest(db, sender, two)).rejects.toThrow('chỉ một người nhận')
    const { id } = await createRequest(db, sender, { lines: [line(), line({ payee: { name: ' anh năm ' } })] })
    expect((await statusOf(id)).payee).toBe('Anh Năm')
  })

  it('mỗi phiếu chỉ một loại khoản chi', async () => {
    const mixed = { lines: [line(), line({ type: 'manual_advance', title: 'Mua bóng đèn' })] }
    await expect(createRequest(db, sender, mixed)).rejects.toThrow('chỉ một loại khoản chi')
  })

  const refundLine = (over: object = {}) =>
    line({
      type: 'manual_refund',
      refundKind: 'overpaid',
      title: 'Phòng 301, khách Nam',
      note: 'Khách chuyển dư 300k tiền phòng',
      amount: 300000,
      ...over,
    })
  /** Ảnh đã tải lên của một khoản (bản ghi tệp đã xác nhận, gắn theo mã khoản). */
  const addLinePhoto = async (requestId: string, lineId: string) => {
    await db.insert(files).values({
      storageKey: `payment_request/${requestId}/${lineId}.webp`,
      name: 'anh.webp',
      contentType: 'image/webp',
      ownerType: 'payment_request',
      ownerId: requestId,
      meta: { lineId },
      confirmedAt: new Date(),
    })
  }

  it('hoàn tiền khách: ghi lý do vào nội dung, có ảnh mới duyệt, chi ra Thu chi nhóm Khác', async () => {
    const lineId = crypto.randomUUID()
    const { id } = await createRequest(db, sender, { lines: [refundLine({ lineId })] })
    const saved = (await getRequest(db, sender, id)).data.lines[0]
    expect(saved).toMatchObject({
      id: lineId,
      refundKind: 'overpaid',
      note: 'Khách chuyển dư 300k tiền phòng',
      title: 'Hoàn tiền khách (Chuyển dư): Phòng 301, khách Nam',
    })
    await expect(approveRequest(db, approver, { id, revision: 1 })).rejects.toThrow('chưa có hình ảnh')
    await addLinePhoto(id, lineId)
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    const rows = await db.select().from(expenses)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ category: 'other', amount: 300000, payee: 'Anh Năm' })
  })

  it('hoàn tiền khách: mỗi khoản cần ảnh riêng, ảnh của khoản khác không tính', async () => {
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()]
    const { id } = await createRequest(db, sender, {
      lines: [refundLine({ lineId: a }), refundLine({ lineId: b, title: 'Phòng 302' })],
    })
    await addLinePhoto(id, a)
    await expect(approveRequest(db, approver, { id, revision: 1 })).rejects.toThrow('Phòng 302')
    await addLinePhoto(id, b)
    await approveRequest(db, approver, { id, revision: 1 })
    expect((await statusOf(id)).status).toBe('approved')
  })

  it('khoản thường: có mã và ghi chú riêng, không bắt buộc ảnh để duyệt', async () => {
    const lineId = crypto.randomUUID()
    const { id } = await createRequest(db, sender, { lines: [line({ lineId, note: 'Thợ đến ngày 18/12' })] })
    expect((await getRequest(db, sender, id)).data.lines[0]).toMatchObject({ id: lineId, note: 'Thợ đến ngày 18/12' })
    await approveRequest(db, approver, { id, revision: 1 })
    expect((await statusOf(id)).status).toBe('approved')
  })

  it('hoàn tiền khách phải chọn lý do và có ghi chú riêng', async () => {
    await expect(createRequest(db, sender, { lines: [refundLine({ refundKind: null })] })).rejects.toThrow(
      'Chọn lý do hoàn tiền',
    )
    await expect(createRequest(db, sender, { lines: [refundLine({ note: '' })] })).rejects.toThrow('nhập ghi chú')
  })

  it('khoản Khác: nhân viên tự điền nội dung, chi ra Thu chi nhóm Khác', async () => {
    const other = line({ type: 'manual_other', title: 'Phí gửi xe sự kiện', amount: 120000 })
    const { id } = await createRequest(db, sender, { lines: [other] })
    expect((await getRequest(db, sender, id)).data.lines[0]).toMatchObject({
      type: 'manual_other',
      title: 'Phí gửi xe sự kiện',
      refundKind: null,
    })
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, paying(id))
    expect((await db.select().from(expenses))[0]).toMatchObject({ category: 'other', amount: 120000 })
  })

  it('quyền Lập phiếu không cần duyệt: phiếu mình lập vào thẳng Chờ chi và sửa được khi chưa chi', async () => {
    const direct = await user('Trực', ['payments_direct'])
    const { id } = await createRequest(db, direct, { lines: [line()] })
    expect(await approveSavedDirectly(db, direct, id)).toBe(true)
    await updateRequest(db, direct, { id, revision: 1, lines: [line({ amount: 90000 })] })
    expect(await approveSavedDirectly(db, direct, id)).toBe(true)
    expect((await getRequest(db, direct, id)).status).toBe('approved')
    // Phiếu của người khác thì vẫn phải qua duyệt.
    const theirs = await createRequest(db, sender, { lines: [line()] })
    expect(await approveSavedDirectly(db, direct, theirs.id)).toBe(false)
  })

  it('quản trị viên lập hay sửa phiếu thì vào thẳng Chờ chi; nhân viên và phiếu thiếu ảnh vẫn chờ duyệt', async () => {
    const boss = await admin()
    const statusOf = async (id: string) => (await getRequest(db, boss, id)).status

    const own = await createRequest(db, boss, { lines: [line()] })
    expect(await approveSavedDirectly(db, boss, own.id)).toBe(true)
    expect(await statusOf(own.id)).toBe('approved')
    // Sửa phiếu đã duyệt đưa về chờ duyệt, quản trị viên lưu là duyệt lại luôn.
    await updateRequest(db, boss, { id: own.id, revision: 1, lines: [line({ amount: 90000 })] })
    expect(await approveSavedDirectly(db, boss, own.id)).toBe(true)

    const theirs = await createRequest(db, sender, { lines: [line()] })
    expect(await approveSavedDirectly(db, sender, theirs.id)).toBe(false)
    expect(await statusOf(theirs.id)).toBe('pending')
    expect(await approveSavedDirectly(db, boss, theirs.id)).toBe(true)

    const lineId = crypto.randomUUID()
    const refund = await createRequest(db, boss, { lines: [refundLine({ lineId })] })
    expect(await approveSavedDirectly(db, boss, refund.id)).toBe(false)
    await addLinePhoto(refund.id, lineId)
    expect(await approveSavedDirectly(db, boss, refund.id)).toBe(true)
  })

  it('không cần quyền nào cũng lập được phiếu ở cơ sở được cấp, vẫn chờ duyệt', async () => {
    const worker = await user('Hà', [])
    for (const type of ['manual_repair', 'manual_refund', 'manual_other']) {
      const input = { lines: [line({ type, refundKind: 'misdirected', title: 'Thử', note: 'Thử', amount: 50000 })] }
      const { id } = await createRequest(db, worker, input)
      expect((await getRequest(db, worker, id)).status).toBe('pending')
    }
  })

  it('khung xem nhanh của bảo trì, mua hàng, khoản ứng có đủ thông tin', async () => {
    const boss = await admin()
    const [room] = await db.insert(rooms).values({ facilityId, code: '101' }).returning()
    const job = await createJob(db, boss, {
      name: 'Vệ sinh máy lạnh',
      facilityId,
      roomId: room.id,
      intervalValue: 3,
      intervalUnit: 'month',
      scheduleMode: 'from_completion',
      anchorDate: '2026-11-01',
    })
    await logJobDone(db, boss, { jobId: job.id, doneOn: '2026-11-02', cost: 120000, note: 'Thay gas' })
    const category = await createAssetCategory(db, boss, { name: 'Máy lạnh', group: 'asset', codePrefix: 'ML' })
    const model = await createAssetModel(db, boss, { categoryId: category.id, name: 'Máy lạnh 1HP' })
    await createPurchase(db, boss, { modelId: model.id, facilityId, quantity: 2 })
    await advanceOf(sender.userId)

    const form = await getRequestFormData(db, boss)
    expect(form.logs[0].details).toEqual(
      expect.arrayContaining([
        ['Phòng', '101'],
        ['Người làm', 'Quản trị'],
        ['Ghi chú', 'Thay gas'],
      ]),
    )
    expect(form.purchases[0].details).toEqual(expect.arrayContaining([['Danh mục', 'Máy lạnh']]))
    expect(form.advances[0].details).toEqual(
      expect.arrayContaining([
        ['Người ứng', 'An'],
        ['Người ghi', 'An'],
        ['Toà', 'Thảo Điền'],
      ]),
    )
  })

  it('xem nhanh ở danh sách: đủ chi tiết khoản gốc, kể cả khi đã chi', async () => {
    const boss = await admin()
    const { incidentLine, advanceLine } = await threeSources(boss)
    const { id } = await createRequest(db, boss, { lines: [incidentLine] })
    const [incident] = await getRequestLineDetails(db, boss, id)
    expect(incident).toContainEqual(['Toà', 'Thảo Điền'])
    expect(incident).toContainEqual(['Chi phí', '300.000 ₫'])
    // Phiếu chờ duyệt: người chỉ xem phiếu, không có tên trong sự cố, chưa xem được sự cố.
    const onlooker = await user('Xem phiếu', ['payments_view'])
    expect(await getRequestLineDetails(db, onlooker, id)).toEqual([[['Toà', 'Thảo Điền']]])
    // Người duyệt xem được dù không có quyền Sự cố, không có tên trong đó.
    const [seen] = await getRequestLineDetails(db, approver, id)
    expect(seen).toContainEqual(['Chi phí', '300.000 ₫'])
    await expect(getIncidentPeek(db, approver, incidentLine.sourceId!)).resolves.toMatchObject({
      canEdit: false,
      canComment: false,
    })

    const advance = await createRequest(db, boss, { lines: [advanceLine] })
    await approveRequest(db, boss, { id: advance.id, revision: 1 })
    await payRequest(db, boss, { ...paying(advance.id), sourceMethod: 'external' })
    const [paid] = await getRequestLineDetails(db, boss, advance.id)
    expect(paid).toContainEqual(['Người ứng', 'An'])

    await expect(getRequestLineDetails(db, await user('Lạ', []), id)).rejects.toThrow(NotFoundError)
  })

  it('khoản ứng từ Quỹ không chỉnh được giá', async () => {
    const cash = await advanceOf(sender.userId)
    const boss = await admin()
    const { id } = await createRequest(db, boss, { lines: [{ type: 'advance', sourceId: cash.id }] })
    const change = { id, revision: 1, index: 0, amount: 150000, reason: 'Thiếu chứng từ' }
    await expect(adjustRequestLine(db, boss, change)).rejects.toThrow('hoàn đúng số đã ứng')
  })

  it('đổi phương thức chi từ tiền mặt sang chuyển khoản ở Quỹ kế toán: hoàn quỹ và cập nhật khoản chi', async () => {
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 2_000_000, occurredOn: '2026-11-19', note: '' })
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, { ...paying(id), expenseMethod: 'cash' })

    expect((await getFinanceCash(db, payer)).balance).toBe(1_150_000)
    expect((await db.select().from(expenses))[0]?.method).toBe('cash')

    await changePaidRequestMethodToTransfer(db, payer, id)

    const book = await getFinanceCash(db, payer)
    expect(book.balance).toBe(2_000_000)
    expect(book.rows).toHaveLength(1)
    expect(book.rows[0]?.kind).toBe('topup')
    expect((await db.select().from(expenses))[0]?.method).toBe('transfer')
    expect((await statusOf(id)).status).toBe('paid')
  })

  it('xoá khoản chi ở Quỹ kế toán: hoàn quỹ, gỡ khoản chi và đưa phiếu về Chờ chi để chi lại', async () => {
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 2_000_000, occurredOn: '2026-11-19', note: '' })
    const { id } = await createRequest(db, sender, repair())
    await approveRequest(db, approver, { id, revision: 1 })
    await payRequest(db, payer, { ...paying(id), expenseMethod: 'cash' })

    await reopenPaidRequest(db, payer, id)

    expect((await getFinanceCash(db, payer)).balance).toBe(2_000_000)
    expect(await db.select().from(expenses)).toHaveLength(0)
    expect((await statusOf(id)).status).toBe('approved')

    await payRequest(db, payer, { ...paying(id), expenseMethod: 'cash' })
    expect((await getFinanceCash(db, payer)).balance).toBe(1_150_000)
    expect(await db.select().from(expenses)).toHaveLength(1)
    expect((await statusOf(id)).status).toBe('paid')
  })

  it('một hình thức thực chi cho cả phiếu, hoặc chọn riêng từng dòng: chỉ dòng tiền mặt trừ Quỹ kế toán', async () => {
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 2_000_000, occurredOn: '2026-11-19', note: '' })
    const two = async () => {
      const { id } = await createRequest(db, sender, { lines: [line(), line({ title: 'Thay ống', amount: 300000 })] })
      await approveRequest(db, approver, { id, revision: 1 })
      return id
    }
    const base = (id: string) => ({ id, revision: 1, paidOn: '2026-11-20' })

    const whole = await two()
    await payRequest(db, payer, { ...base(whole), method: 'cash' })
    expect((await getFinanceCash(db, payer)).balance).toBe(850_000)

    const mixed = await two()
    await expect(payRequest(db, payer, { ...base(mixed), lineMethods: ['cash'] })).rejects.toThrow('từng dòng')
    await payRequest(db, payer, { ...base(mixed), lineMethods: ['transfer', 'cash'] })
    expect((await getFinanceCash(db, payer)).balance).toBe(550_000)
    const rows = await db.select().from(expenses).where(eq(expenses.paymentRequestId, mixed))
    expect(rows.map((r) => [r.amount, r.method]).sort((a, b) => Number(a[0]) - Number(b[0]))).toEqual([
      [300000, 'cash'],
      [850000, 'transfer'],
    ])

    // Danh sách cho biết phiếu đã chi bằng gì để lọc và đối chiếu.
    const methods = new Map((await listRequests(db, sender)).map((r) => [r.id, r.payMethod]))
    expect([methods.get(whole), methods.get(mixed)]).toEqual(['cash', 'mixed'])

    // Mở lại chỉ hoàn đúng phần tiền mặt đã trừ.
    await reopenPaidRequest(db, payer, mixed)
    expect((await getFinanceCash(db, payer)).balance).toBe(850_000)
  })

  it('quỹ thiếu cho phần tiền mặt của phiếu chi hỗn hợp thì cả phiếu không ghi', async () => {
    await addFinanceCashEntry(db, payer, { kind: 'topup', amount: 100_000, occurredOn: '2026-11-19', note: '' })
    const { id } = await createRequest(db, sender, { lines: [line(), line({ title: 'Thay ống', amount: 300000 })] })
    await approveRequest(db, approver, { id, revision: 1 })
    await expect(
      payRequest(db, payer, { id, revision: 1, paidOn: '2026-11-20', lineMethods: ['transfer', 'cash'] }),
    ).rejects.toThrow('không đủ')
    expect(await db.select().from(expenses)).toHaveLength(0)
    expect((await statusOf(id)).status).toBe('approved')
  })
})
