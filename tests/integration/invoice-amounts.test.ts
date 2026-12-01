import { beforeEach, describe, expect, it, vi } from 'vitest'
import { facilities, invoiceLines, invoices, leases, payments, rooms, tenants } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { listLeaseTargets } from '@/modules/cashbook/server/cashbook/service'
import { getDashboard } from '@/modules/dashboard/server/dashboard/service'
import { loadRoomChangeBlockers } from '@/modules/leasing/server/addenda/finalize'
import { readInvoiceAmounts } from '@/modules/leasing/server/invoices/amounts'
import { getInvoiceDetail, leaseDebt, listInvoices } from '@/modules/leasing/server/invoices/service'
import { createTestDb } from '../helpers/db'

describe('đối chiếu số tiền hóa đơn', () => {
  let db: DB
  let ctx: AccessContext
  let leaseId: string
  let invoiceId: string
  let emptyId: string

  beforeEach(async () => {
    db = await createTestDb()
    const [a, b] = await db
      .insert(facilities)
      .values([
        { code: 'A', name: 'A' },
        { code: 'B', name: 'B' },
      ])
      .returning()
    ctx = {
      userId: crypto.randomUUID(),
      email: 'a@x.test',
      fullName: 'A',
      permissions: new Set(['invoices', 'cashbook']),
      facilityIds: new Set([a.id]),
      isAdmin: false,
    }
    const makeLease = async (facilityId: string, code: string) => {
      const [room] = await db.insert(rooms).values({ facilityId, code }).returning()
      const [tenant] = await db
        .insert(tenants)
        .values({ kind: 'vietnamese', fullName: code, phone: code, idNumber: code, homeFacilityId: facilityId })
        .returning()
      return (
        await db
          .insert(leases)
          .values({
            code: `HD-${code}`,
            roomId: room.id,
            tenantId: tenant.id,
            startDate: '2026-01-01',
            endDate: '2027-01-01',
            monthlyRent: 1,
            depositAmount: 0,
          })
          .returning()
      )[0].id
    }
    leaseId = await makeLease(a.id, 'A1')
    const other = await makeLease(b.id, 'B1')
    const makeInvoice = async (
      code: string,
      lease: string,
      facilityId: string,
      kind: 'monthly' | 'termination',
      status: 'draft' | 'approved',
    ) =>
      (
        await db
          .insert(invoices)
          .values({
            code,
            leaseId: lease,
            facilityId,
            kind,
            status,
            periodStart: '2026-01-01',
            periodEnd: '2026-01-31',
            issueDate: '2026-01-01',
            dueDate: '2026-01-10',
          })
          .returning()
      )[0].id
    invoiceId = await makeInvoice('MONTH', leaseId, a.id, 'monthly', 'approved')
    const draft = await makeInvoice('DRAFT', leaseId, a.id, 'monthly', 'draft')
    const term = await makeInvoice('TERM', leaseId, a.id, 'termination', 'approved')
    const outside = await makeInvoice('OUTSIDE', other, b.id, 'monthly', 'approved')
    emptyId = await makeInvoice('EMPTY', leaseId, a.id, 'monthly', 'draft')
    await db.insert(invoiceLines).values([
      { invoiceId, type: 'rent', description: 'Phòng', quantity: 1, unitPrice: 700000, amount: 700000 },
      { invoiceId, type: 'fee', description: 'Phí', quantity: 1, unitPrice: 300000, amount: 300000 },
      { invoiceId: draft, type: 'rent', description: 'Nháp', quantity: 1, unitPrice: 400000, amount: 400000 },
      { invoiceId: term, type: 'fee', description: 'Thanh lý', quantity: 1, unitPrice: 200000, amount: 200000 },
      {
        invoiceId: outside,
        type: 'rent',
        description: 'Ngoài phạm vi',
        quantity: 1,
        unitPrice: 900000,
        amount: 900000,
      },
    ])
    await db.insert(payments).values([
      { invoiceId, amount: 200000, paidOn: '2026-01-02', method: 'cash', receivedBy: ctx.userId },
      { invoiceId, amount: 100000, paidOn: '2026-01-03', method: 'wallet', receivedBy: ctx.userId },
    ])
  })

  it('cộng độc lập các dòng và khoản thu, giữ số 0 và bỏ ID lặp', async () => {
    const result = await readInvoiceAmounts(db, [invoiceId, emptyId, invoiceId, crypto.randomUUID()])
    expect(result.size).toBe(3)
    expect(result.get(invoiceId)).toEqual({ total: 1000000, paid: 300000 })
    expect(result.get(emptyId)).toEqual({ total: 0, paid: 0 })
    expect([...result.values()].filter((x) => x.total === 0 && x.paid === 0)).toHaveLength(2)
  })

  it('không truy vấn khi rỗng và chỉ dùng hai truy vấn cho một hay nhiều ID', async () => {
    const facilityId = [...ctx.facilityIds][0]
    const more = await db
      .insert(invoices)
      .values(
        Array.from({ length: 49 }, (_, i) => ({
          code: `BATCH-${i}`,
          leaseId,
          facilityId,
          kind: 'monthly' as const,
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          issueDate: '2026-01-01',
        })),
      )
      .returning()
    const select = vi.spyOn(db, 'select')
    expect(await readInvoiceAmounts(db, [])).toEqual(new Map())
    expect(select).toHaveBeenCalledTimes(0)
    await readInvoiceAmounts(db, [invoiceId])
    expect(select).toHaveBeenCalledTimes(2)
    select.mockClear()
    await readInvoiceAmounts(db, [invoiceId, ...more.map((row) => row.id)])
    expect(select).toHaveBeenCalledTimes(2)
    select.mockRestore()
  })

  it('giữ nguyên tổng âm khi hóa đơn có dòng điều chỉnh âm', async () => {
    await db.insert(invoiceLines).values({
      invoiceId: emptyId,
      type: 'adjustment',
      description: 'Giảm trừ',
      quantity: 1,
      unitPrice: -50000,
      amount: -50000,
    })
    expect((await readInvoiceAmounts(db, [emptyId])).get(emptyId)).toEqual({ total: -50000, paid: 0 })
  })

  it('đọc được qua transaction hiện tại', async () => {
    await db.transaction(async (tx) => {
      expect((await readInvoiceAmounts(tx, [invoiceId])).get(invoiceId)).toEqual({ total: 1000000, paid: 300000 })
    })
  })

  it('giữ danh sách và chi tiết, quyền xem, thứ tự dòng và số tiền đã thu', async () => {
    await db.insert(invoiceLines).values({
      invoiceId,
      type: 'adjustment',
      description: 'Giảm trừ',
      quantity: 1,
      unitPrice: -100000,
      amount: -100000,
    })
    const viewer: AccessContext = { ...ctx, permissions: new Set(['invoices_view']) }
    const list = await listInvoices(db, viewer, {})
    const row = list.find((invoice) => invoice.id === invoiceId)
    expect(row).toMatchObject({ total: 900000, paid: 300000, dueDate: '2026-01-10', state: 'overdue' })
    expect(list.some((invoice) => invoice.code === 'OUTSIDE')).toBe(false)
    const detail = await getInvoiceDetail(db, viewer, invoiceId)
    expect(detail).toMatchObject({ total: 900000, paid: 300000, state: 'overdue' })
    expect(detail.lines.map((line) => line.amount)).toEqual([700000, 300000, -100000])
    expect(detail.payments.map((payment) => payment.amount)).toEqual([200000, 100000])
    await expect(getInvoiceDetail(db, { ...viewer, facilityIds: new Set() }, invoiceId)).rejects.toThrow()
    await expect(getInvoiceDetail(db, viewer, crypto.randomUUID())).rejects.toThrow()
  })

  it('bốn nơi giữ phạm vi, trạng thái, ví và thanh lý như hiện tại', async () => {
    expect(await leaseDebt(db, ctx, leaseId)).toBe(900000)
    expect(await loadRoomChangeBlockers(db, leaseId)).toEqual({
      drafts: [
        { code: 'DRAFT', period: '01/2026' },
        { code: 'EMPTY', period: '01/2026' },
      ],
      unpaid: [{ code: 'MONTH', period: '01/2026', owed: 700000 }],
    })
    expect((await listLeaseTargets(db, ctx)).map(({ leaseId, debt }) => ({ leaseId, debt }))).toEqual([
      { leaseId, debt: 900000 },
    ])
    expect((await getDashboard(db, ctx, '2026-03-01')).stats.overdueDebt).toBe(900000)
  })
})
