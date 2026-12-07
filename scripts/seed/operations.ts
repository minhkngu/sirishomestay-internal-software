import { eq } from 'drizzle-orm'
import {
  assets,
  contactLinks,
  contacts,
  maintenanceJobs,
  purchaseEvents,
  purchases,
  shortTermCashCategories,
  shortTermCashTransactions,
} from '@/db'
import { addDays } from '@/domain/dates'
import type { SeedModule } from './types'

const CONTACTS = [
  { name: 'Anh Tư', phone: '0903112233', group: 'electrician' },
  { name: 'Anh Năm', phone: '0903555666', group: 'plumber' },
  { name: 'Điện lạnh Phát', phone: '0909000111', group: 'aircon' },
  { name: 'Chị Hoa dọn vệ sinh', phone: '0912345678', group: 'cleaning' },
]

/** Liên hệ, việc định kỳ và một món đang mua có cọc (dữ liệu mẫu). */
export const operationsSeed: SeedModule = {
  name: 'operations',
  async isSeeded({ db }) {
    return (await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.isDemo, true)).limit(1)).length > 0
  },
  async run({ db, rng, state, today }) {
    const facilityId = Object.values(state.facilityIds)[0]
    const userId = Object.values(state.userIds)[0]
    if (!facilityId || !userId) return
    const people = await db
      .insert(contacts)
      .values(CONTACTS.map((c) => ({ ...c, isDemo: true })))
      .returning()
    const jobs = [
      ['Vệ sinh máy lạnh', 3, 'month', 'from_completion', addDays(today, -3)],
      ['Cọ bồn nước mái', 6, 'month', 'fixed', addDays(today, 5)],
      ['Kiểm tra bình chữa cháy', 1, 'year', 'fixed', addDays(today, 40)],
    ] as const
    await db.insert(maintenanceJobs).values(
      jobs.map(([name, v, unit, mode, due]) => ({
        name,
        facilityId,
        intervalValue: v,
        intervalUnit: unit,
        scheduleMode: mode,
        anchorDate: due,
        nextDueOn: due,
        createdBy: userId,
        isDemo: true,
      })),
    )
    const used = (await db.select({ code: purchases.code }).from(purchases)).map((p) => Number(p.code.slice(3)) || 0)
    const seq = String(Math.max(0, ...used) + 1).padStart(4, '0')
    const [purchase] = await db
      .insert(purchases)
      .values({
        code: `MH-${seq}`,
        facilityId,
        name: 'Máy lạnh Daikin 1.5HP',
        brand: 'Daikin',
        model: 'FTKA35VMVM',
        trackingGroup: 'asset',
        quantity: 1,
        expectedPrice: 12_000_000,
        state: 'received',
        receivedOn: addDays(today, -1),
        receivedBy: userId,
        createdBy: userId,
      })
      .returning()
    await db.insert(assets).values({
      code: `TS-MH${seq}`,
      name: 'Máy lạnh Daikin 1.5HP',
      brand: 'Daikin',
      model: 'FTKA35VMVM',
      category: 'Điện lạnh',
      value: 12_000_000,
      locationKind: 'unassigned',
      locationId: facilityId,
      facilityId,
      purchaseId: purchase.id,
      searchText: `ts-mh${seq} may lanh daikin 1.5hp ftka35vmvm dien lanh`,
      isDemo: true,
    })
    // Mục "Mua sắm" là mục cố định: dùng lại nếu đã có, không tạo trùng
    const [existing] = await db
      .select()
      .from(shortTermCashCategories)
      .where(eq(shortTermCashCategories.linkType, 'purchase'))
      .limit(1)
    const cat =
      existing ??
      (
        await db
          .insert(shortTermCashCategories)
          .values({ direction: 'out', name: 'Mua sắm', linkType: 'purchase', sortOrder: 21 })
          .returning()
      )[0]
    const [cash] = await db
      .insert(shortTermCashTransactions)
      .values({
        kind: 'cash_out',
        amount: 5_000_000,
        occurredOn: addDays(today, -2),
        facilityId,
        categoryId: cat.id,
        note: `Mua hàng: MH-${seq} · Máy lạnh Daikin 1.5HP`,
        purchaseId: purchase.id,
        purchaseKind: 'deposit',
        recordedBy: userId,
        isDemo: true,
      })
      .returning()
    await db.insert(purchaseEvents).values([
      { purchaseId: purchase.id, type: 'created', occurredOn: addDays(today, -3), actorId: userId },
      {
        purchaseId: purchase.id,
        type: 'deposit',
        occurredOn: addDays(today, -2),
        amount: 5_000_000,
        cashTransactionId: cash.id,
        actorId: userId,
      },
      { purchaseId: purchase.id, type: 'received', occurredOn: addDays(today, -1), actorId: userId },
    ])
    await db.insert(contactLinks).values({
      contactId: rng.pick(people.filter((p) => p.group === 'aircon')).id,
      entityType: 'asset_purchase',
      entityId: purchase.id,
      role: 'Nhà cung cấp',
    })
  },
}
