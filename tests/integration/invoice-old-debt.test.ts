import { expect, it } from 'vitest'
import { facilities, invoiceLines, invoices, leases, payments, rooms, tenants } from '@/db'
import { outstandingBefore } from '@/modules/leasing/server/invoices/queries'
import { createTestDb } from '../helpers/db'

it('nợ cũ là phần còn thiếu của các hoá đơn đã duyệt kỳ trước, cùng hợp đồng', async () => {
  const db = await createTestDb()
  const [facility] = await db.insert(facilities).values({ code: 'T', name: 'Test' }).returning()
  const [tenant] = await db
    .insert(tenants)
    .values({
      kind: 'vietnamese',
      homeFacilityId: facility.id,
      fullName: 'Khách',
      phone: '0901234567',
      idNumber: '012345678901',
    })
    .returning()
  const lease = async (code: string) => {
    const [room] = await db.insert(rooms).values({ facilityId: facility.id, code }).returning()
    const [row] = await db
      .insert(leases)
      .values({
        code,
        roomId: room.id,
        tenantId: tenant.id,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRent: 1000,
        depositAmount: 1000,
      })
      .returning()
    return row.id
  }
  const own = await lease('101')
  const other = await lease('102')
  const invoice = async (
    leaseId: string,
    month: string,
    amount: number,
    paid: number,
    status: 'draft' | 'approved' = 'approved',
  ) => {
    const [row] = await db
      .insert(invoices)
      .values({
        code: `${leaseId}-${month}`,
        leaseId,
        facilityId: facility.id,
        kind: 'monthly',
        periodStart: `2026-${month}-01`,
        periodEnd: `2026-${month}-28`,
        issueDate: `2026-${month}-01`,
        status,
      })
      .returning()
    await db
      .insert(invoiceLines)
      .values({ invoiceId: row.id, type: 'rent', description: 'Tiền phòng', quantity: 1, unitPrice: amount, amount })
    if (paid)
      await db
        .insert(payments)
        .values({
          invoiceId: row.id,
          paidOn: `2026-${month}-05`,
          amount: paid,
          method: 'cash',
          receivedBy: facility.id,
        })
  }
  await invoice(own, '01', 1000, 400)
  await invoice(own, '02', 500, 500)
  await invoice(own, '03', 700, 0, 'draft')
  await invoice(own, '05', 900, 0)
  await invoice(other, '01', 800, 0)

  expect(await outstandingBefore(db, { leaseId: own, periodStart: '2026-04-01' })).toBe(600)
})
