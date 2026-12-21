import { and, eq } from 'drizzle-orm'
import { purchases } from '@/db'
import { can } from '@/domain/access'
import { formatDateVN } from '@/domain/dates'
import { registerReminderProvider } from '@/modules/platform'

const WAIT_DANGER_DAYS = 14

/** Lô mua hàng đã đặt mà chưa nhận: quá 14 ngày chưa nhận thì báo đỏ. */
registerReminderProvider('purchasing', async (db, ctx, today) => {
  if (!can(ctx, 'purchasing')) return []
  const rows = await db
    .select({
      id: purchases.id,
      code: purchases.code,
      name: purchases.name,
      quantity: purchases.quantity,
      facilityId: purchases.facilityId,
      createdAt: purchases.createdAt,
    })
    .from(purchases)
    .where(and(eq(purchases.state, 'ordered')))
  const items = rows
    .filter((r) => can(ctx, 'purchasing', r.facilityId ?? undefined))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((r) => {
      const orderedOn = r.createdAt.toISOString().slice(0, 10)
      const waited = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${orderedOn}T00:00:00Z`)) / 86400000)
      return {
        label: `${r.code} · ${r.name} × ${r.quantity}`,
        sub: `Đặt ${formatDateVN(orderedOn)} · chờ ${Math.max(0, waited)} ngày`,
        href: '/purchasing',
        severity: waited > WAIT_DANGER_DAYS ? ('danger' as const) : ('info' as const),
        facilityId: r.facilityId ?? undefined,
        roomId: null,
      }
    })
  return [{ kind: 'purchase_waiting', title: 'Lô mua hàng chờ nhận', href: '/purchasing', items }]
})
