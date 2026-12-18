import { eq } from 'drizzle-orm'
import { incidents, shortTermCashCategories, shortTermCashTransactions } from '@/db'
import type { SeedModule } from './types'

type Tx = typeof shortTermCashTransactions.$inferInsert

/** Lùi `days` ngày từ `today` (YYYY-MM-DD). */
function daysAgo(today: string, days: number): string {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

/**
 * Quỹ tiền mặt ngắn hạn: nạp quỹ, thu tiền khách (có khoản còn trong hộp, có tiền thối),
 * chi theo nội dung, nhân viên ứng (đã và chưa hoàn), rút quỹ. Quỹ mỗi cơ sở luôn dương.
 * Ghi `isDemo: false` vì trang Quỹ tiền mặt chỉ liệt kê dòng không phải demo.
 */
export const cashFundSeed: SeedModule = {
  name: 'cash-fund',
  async isSeeded({ db }) {
    return (
      (
        await db
          .select({ id: shortTermCashTransactions.id })
          .from(shortTermCashTransactions)
          .where(eq(shortTermCashTransactions.kind, 'fund_topup'))
          .limit(1)
      ).length > 0
    )
  },
  async run({ db, rng, today, state }) {
    const categories = await db.select().from(shortTermCashCategories)
    const cat = (name: string) => categories.find((c) => c.name === name)?.id ?? null
    const incidentRows = await db.select().from(incidents).where(eq(incidents.isDemo, true))
    const recordedBy =
      state.userIds['minh@siris.demo'] ?? state.userIds['admin@siris.demo'] ?? Object.values(state.userIds)[0]
    if (!recordedBy) return
    const staff = [state.userIds['hung@siris.demo'], state.userIds['vy@siris.demo']].filter(Boolean) as string[]
    const roomsOf = (code: string) => Object.entries(state.roomIds).filter(([k]) => k.startsWith(`${code}:`))

    const rows: Tx[] = []
    for (const [code, facilityId] of Object.entries(state.facilityIds)) {
      const base = { facilityId, recordedBy, isDemo: false } as const
      const room = () => {
        const list = roomsOf(code)
        return list.length ? list[rng.int(0, list.length - 1)][1] : null
      }

      rows.push(
        {
          ...base,
          kind: 'fund_topup',
          amount: 20_000_000,
          occurredOn: daysAgo(today, 30),
          note: 'Kế toán nạp quỹ đầu tháng',
        },
        { ...base, kind: 'fund_topup', amount: 10_000_000, occurredOn: daysAgo(today, 12), note: 'Nạp bổ sung quỹ' },
        { ...base, kind: 'fund_withdraw', amount: 8_000_000, occurredOn: daysAgo(today, 6), note: 'Nộp về kế toán' },
      )

      // Thu tiền khách: tiền phòng, phụ thu, cọc.
      const inCats = ['Tiền phòng', 'Phụ thu (nhận sớm / trả trễ / thêm khách)', 'Tiền cọc', 'Dịch vụ khác']
      for (let i = 0; i < 8; i++) {
        const category = inCats[i % inCats.length]
        const amount = rng.int(3, 24) * 100_000
        const occurredOn = daysAgo(today, rng.int(1, 28))
        const collected = i % 3 === 0
        const inBox = i % 3 !== 1
        rows.push({
          ...base,
          kind: 'cash_in',
          amount,
          occurredOn,
          roomId: room(),
          categoryId: cat(category),
          note: `Khách thanh toán ${category.toLowerCase()}`,
          fundStatus: inBox ? 'in_box' : 'in_fund',
          ...(inBox && collected
            ? { collectedAt: new Date(`${occurredOn}T09:00:00Z`), collectedOn: occurredOn, collectedBy: recordedBy }
            : {}),
          ...(i === 4 ? { changeDueAmount: 50_000 } : {}),
        })
      }

      // Chi theo nội dung.
      const incident = incidentRows.find((r) => r.facilityId === facilityId)
      rows.push(
        {
          ...base,
          kind: 'cash_out',
          amount: 1_200_000,
          occurredOn: daysAgo(today, 20),
          roomId: room(),
          categoryId: cat('Hoàn tiền phòng / tiền cọc'),
          note: 'Hoàn cọc khách trả phòng sớm',
        },
        {
          ...base,
          kind: 'cash_out',
          amount: 350_000,
          occurredOn: daysAgo(today, 15),
          categoryId: cat('Khác'),
          note: 'Văn phòng phẩm, vật tư dọn phòng',
        },
        {
          ...base,
          kind: 'cash_out',
          amount: 780_000,
          occurredOn: daysAgo(today, 9),
          categoryId: cat('Khác'),
          note: 'Gas, nước uống cho khách',
        },
        {
          ...base,
          kind: 'cash_out',
          amount: 650_000,
          occurredOn: daysAgo(today, 4),
          roomId: incident?.roomId ?? room(),
          categoryId: cat('Sửa chữa'),
          incidentId: incident?.id ?? null,
          note: 'Thợ sửa chữa trả tiền mặt',
        },
      )

      // Nhân viên ứng tiền: một khoản đã hoàn, hai khoản chưa hoàn.
      const advancer = staff[code === 'BT' ? 0 : 1] ?? recordedBy
      rows.push(
        {
          ...base,
          kind: 'staff_advance',
          amount: 420_000,
          occurredOn: daysAgo(today, 18),
          categoryId: cat('Khác'),
          advancedByUserId: advancer,
          note: 'Ứng tiền mua đồ dùng',
          reimbursedAt: new Date(`${daysAgo(today, 10)}T08:00:00Z`),
          reimbursedOn: daysAgo(today, 10),
          reimbursedBy: recordedBy,
          reimbursementMethod: 'cash_fund',
        },
        {
          ...base,
          kind: 'staff_advance',
          amount: 260_000,
          occurredOn: daysAgo(today, 5),
          categoryId: cat('Khác'),
          advancedByUserId: advancer,
          note: 'Ứng tiền taxi đưa khách',
        },
        {
          ...base,
          kind: 'staff_advance',
          amount: 150_000,
          occurredOn: daysAgo(today, 2),
          categoryId: cat('Khác'),
          advancedByUserId: advancer,
          note: 'Ứng tiền mua nước giặt',
        },
      )
    }
    if (rows.length) await db.insert(shortTermCashTransactions).values(rows)
  },
}
