import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { facilities, invoiceLines, rooms } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { createLease } from '@/modules/leasing/server/contracts/leases'
import { createDrafts, listInvoices, previewBatch } from '@/modules/leasing/server/invoices/service'
import { createTenant } from '@/modules/tenants/server/tenants/service'
import { createTestDb } from '../helpers/db'

const adminCtx: AccessContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(['invoices', 'contracts', 'tenants', 'settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('sinh hoá đơn hàng loạt theo hình thức và tách tiền thuê / dịch vụ', () => {
  it('hỗ trợ rent_only, services_only và trả rentTotal / serviceTotal ở listInvoices', async () => {
    const db: DB = await createTestDb()
    const [fac] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    const [room] = await db.insert(rooms).values({ facilityId: fac.id, code: '101' }).returning()
    const tenant = await createTenant(db, adminCtx, {
      kind: 'vietnamese',
      homeFacilityId: fac.id,
      fullName: 'Nguyễn Văn An',
      phone: '0901234567',
      idNumber: '012345678901',
    })
    await createLease(db, adminCtx, {
      roomId: room.id,
      tenantId: tenant.id,
      startDate: '2026-11-01',
      endDate: '2027-10-31',
      monthlyRent: 6_000_000,
      depositAmount: 0,
      fees: [
        {
          feeTypeId: null,
          name: 'Phí quản lý',
          unit: 'phòng',
          unitPrice: 300_000,
          quantity: 1,
          quantitySource: 'room',
        },
      ],
      billingCycleMonths: 1,
    })

    const rentPreview = await previewBatch(db, adminCtx, { facilityId: fac.id, period: '2026-12', scope: 'rent_only' })
    expect(rentPreview).toHaveLength(1)
    expect(rentPreview[0].lines.every((l) => l.type === 'rent')).toBe(true)

    const svcPreview = await previewBatch(db, adminCtx, {
      facilityId: fac.id,
      period: '2026-12',
      scope: 'services_only',
    })
    expect(svcPreview).toHaveLength(1)
    expect(svcPreview[0].lines.some((l) => l.type === 'rent')).toBe(false)
    expect(svcPreview[0].lines.some((l) => l.type === 'fee')).toBe(true)

    const created = await createDrafts(db, adminCtx, { facilityId: fac.id, period: '2026-12', scope: 'all' })
    expect(created).toHaveLength(1)
    const lines = await db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, created[0].id))
    expect(lines.some((l) => l.type === 'rent')).toBe(true)
    expect(lines.some((l) => l.type === 'fee')).toBe(true)

    const listed = await listInvoices(db, adminCtx, { facilityId: fac.id })
    const dec = listed.find((x) => x.id === created[0].id)
    expect(dec).toMatchObject({
      rentTotal: 6_000_000,
      serviceTotal: 300_000,
      total: 6_300_000,
    })
  })
})
