import { expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import * as schema from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { removePayment } from '@/modules/leasing/server/invoices/payments'

it.skipIf(!process.env.TEST_POSTGRES_URL)(
  'hai lần gỡ cùng phiếu trên Postgres chỉ hoàn tất và ghi nhật ký một lần',
  async () => {
    const client = postgres(process.env.TEST_POSTGRES_URL!, { max: 4, prepare: false })
    const native = drizzle(client, { schema })
    const db = native as unknown as DB
    const suffix = crypto.randomUUID().slice(0, 8)
    const ctx: AccessContext = {
      userId: crypto.randomUUID(),
      email: 'test@example.test',
      fullName: 'Test',
      permissions: new Set(['invoices']),
      facilityIds: new Set(),
      isAdmin: true,
    }
    try {
      await migrate(native, { migrationsFolder: './drizzle' })
      const [facility] = await db
        .insert(schema.facilities)
        .values({ code: `PAY-${suffix}`, name: 'Test' })
        .returning()
      const [room] = await db.insert(schema.rooms).values({ facilityId: facility.id, code: '101' }).returning()
      const [tenant] = await db
        .insert(schema.tenants)
        .values({ kind: 'vietnamese', homeFacilityId: facility.id, fullName: 'Test', phone: suffix, idNumber: suffix })
        .returning()
      const [lease] = await db
        .insert(schema.leases)
        .values({
          code: `PAY-${suffix}`,
          roomId: room.id,
          tenantId: tenant.id,
          startDate: '2026-01-01',
          endDate: '2027-01-01',
          monthlyRent: 100,
          depositAmount: 0,
        })
        .returning()
      const [invoice] = await db
        .insert(schema.invoices)
        .values({
          code: `PAY-${suffix}`,
          leaseId: lease.id,
          facilityId: facility.id,
          kind: 'monthly',
          status: 'approved',
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          issueDate: '2026-01-01',
        })
        .returning()
      const [payment] = await db
        .insert(schema.payments)
        .values({ invoiceId: invoice.id, amount: 100000, method: 'cash', paidOn: '2026-01-02', receivedBy: ctx.userId })
        .returning()
      const results = await Promise.allSettled([removePayment(db, ctx, payment.id), removePayment(db, ctx, payment.id)])
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      expect(
        await db.select().from(schema.tenantWalletEntries).where(eq(schema.tenantWalletEntries.tenantId, tenant.id)),
      ).toHaveLength(1)
      expect(await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, payment.id))).toHaveLength(1)
    } finally {
      await client.end()
    }
  },
  30000,
)
