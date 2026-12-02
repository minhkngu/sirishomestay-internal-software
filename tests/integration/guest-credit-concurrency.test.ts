import { expect, it } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import * as schema from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { applyGuestCredit, createGuestCredit, listGuestCredits } from '@/modules/short-term/server/cash-fund/service'

it.skipIf(!process.env.TEST_POSTGRES_URL)(
  'hai lần dùng đồng thời không vượt số tiền có của khách',
  async () => {
    const client = postgres(process.env.TEST_POSTGRES_URL!, { max: 4, prepare: false })
    const native = drizzle(client, { schema })
    const db = native as unknown as DB
    const ctx: AccessContext = {
      userId: crypto.randomUUID(),
      email: 'test@example.test',
      fullName: 'Test',
      permissions: new Set(['short_term_cash']),
      facilityIds: new Set(),
      isAdmin: true,
    }
    try {
      await migrate(native, { migrationsFolder: './drizzle' })
      await db
        .insert(schema.userProfiles)
        .values({ id: ctx.userId, email: `${ctx.userId}@test.local`, fullName: ctx.fullName })
      const credit = await createGuestCredit(db, ctx, {
        guestName: `Test ${crypto.randomUUID()}`,
        source: 'bank_transfer',
        originalAmount: 500000,
        occurredOn: '2026-11-28',
      })
      const input = { kind: 'apply', amount: 350000, usedOn: '2026-11-28' }
      const results = await Promise.allSettled([
        applyGuestCredit(db, ctx, credit.id, input),
        applyGuestCredit(db, ctx, credit.id, input),
      ])
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      expect((await listGuestCredits(db, ctx)).find((item) => item.id === credit.id)?.remainingAmount).toBe(150000)
    } finally {
      await client.end()
    }
  },
  30000,
)
