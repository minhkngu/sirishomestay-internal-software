import { sql } from 'drizzle-orm'
import { financeCashEntries, paymentRequestEvents, paymentRequests } from '@/db'
import type { Payee, RequestLine } from '@/modules/payments/domain/payment-request'
import type { SeedModule } from './types'

/** Lùi `days` ngày từ `today` (YYYY-MM-DD). */
function daysAgo(today: string, days: number): string {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

const at = (today: string, days: number, hour = 9) =>
  new Date(`${daysAgo(today, days)}T${String(hour).padStart(2, '0')}:00:00+07:00`)

const payee = (name: string, bankName = '', bankAccount = ''): Payee => ({
  name,
  phone: '',
  bankName,
  bankAccount,
  bankAccountName: bankAccount ? name.toUpperCase() : '',
})

type Spec = {
  facility: 'TD' | 'BT' | 'both'
  title: string
  note?: string
  status: 'pending' | 'returned' | 'approved' | 'paid'
  daysAgo: number
  returnReason?: string
  lines: {
    type: 'manual_repair' | 'manual_advance'
    facility: 'TD' | 'BT'
    title: string
    amount: number
    payee: Payee
  }[]
}

const SPECS: Spec[] = [
  {
    facility: 'TD',
    title: 'Sửa chữa điều hoà phòng 301',
    status: 'pending',
    daysAgo: 1,
    lines: [
      {
        type: 'manual_repair',
        facility: 'TD',
        title: 'Thay block máy lạnh phòng 301',
        amount: 3_200_000,
        payee: payee('Điện lạnh Hoàng Phát', 'Vietcombank', '0071001234567'),
      },
    ],
  },
  {
    facility: 'BT',
    title: 'Sơn lại hành lang tầng 2',
    status: 'pending',
    daysAgo: 2,
    lines: [
      {
        type: 'manual_repair',
        facility: 'BT',
        title: 'Công sơn hành lang tầng 2',
        amount: 4_500_000,
        payee: payee('Tổ thợ sơn Minh Tâm', 'Techcombank', '19036789012345'),
      },
      {
        type: 'manual_repair',
        facility: 'BT',
        title: 'Vật tư sơn, bả',
        amount: 2_150_000,
        payee: payee('Tổ thợ sơn Minh Tâm', 'Techcombank', '19036789012345'),
      },
    ],
  },
  {
    facility: 'TD',
    title: 'Hoàn ứng mua dụng cụ vệ sinh',
    status: 'returned',
    daysAgo: 5,
    returnReason: 'Thiếu hoá đơn, bổ sung ảnh hoá đơn rồi gửi lại',
    lines: [
      {
        type: 'manual_advance',
        facility: 'TD',
        title: 'Hoàn ứng: Mua dụng cụ vệ sinh',
        amount: 860_000,
        payee: payee('Trần Thị Mai', 'MB Bank', '0987654321'),
      },
    ],
  },
  {
    facility: 'both',
    title: 'Thanh toán thợ sửa điện hai cơ sở',
    note: 'Đợt tháng này',
    status: 'approved',
    daysAgo: 4,
    lines: [
      {
        type: 'manual_repair',
        facility: 'TD',
        title: 'Thay công tắc, ổ cắm các phòng tầng 3',
        amount: 1_800_000,
        payee: payee('Thợ điện Lê Văn Hải', 'ACB', '27388991'),
      },
      {
        type: 'manual_repair',
        facility: 'BT',
        title: 'Đi lại dây điện khu chung',
        amount: 2_400_000,
        payee: payee('Thợ điện Lê Văn Hải', 'ACB', '27388991'),
      },
    ],
  },
  {
    facility: 'BT',
    title: 'Thông tắc đường ống toà Bình Thạnh',
    status: 'paid',
    daysAgo: 10,
    lines: [
      {
        type: 'manual_repair',
        facility: 'BT',
        title: 'Thông tắc đường ống thoát nước',
        amount: 1_500_000,
        payee: payee('Dịch vụ thông tắc 24h', 'BIDV', '31410001234'),
      },
    ],
  },
]

/**
 * Yêu cầu thanh toán (Đề nghị chi): một phiếu mỗi trạng thái (chờ duyệt, bị trả lại, đã duyệt, đã chi),
 * gồm cả đợt hai cơ sở. Chỉ dùng khoản nhập tay nên không giữ chỗ khoản gốc nào.
 */
export const paymentsSeed: SeedModule = {
  name: 'payments',
  async isSeeded({ db }) {
    return (await db.select({ id: paymentRequests.id }).from(paymentRequests).limit(1)).length > 0
  },
  async run({ db, today, state }) {
    const creator =
      state.userIds['minh@siris.demo'] ?? state.userIds['admin@siris.demo'] ?? Object.values(state.userIds)[0]
    const approver = state.userIds['admin@siris.demo'] ?? creator
    if (!creator || !approver) return

    const [{ max }] = await db
      .select({ max: sql<number>`coalesce(max(substring(${paymentRequests.code} from 4)::int), 0)::int` })
      .from(paymentRequests)
    let n = max
    let paid: { id: string; code: string; amount: number; on: string } | null = null
    for (const spec of SPECS) {
      const lines: RequestLine[] = spec.lines.map((l) => ({
        type: l.type,
        sourceId: null,
        facilityId: state.facilityIds[l.facility] ?? null,
        roomId: null,
        title: l.title,
        amount: l.amount,
        purchaseKind: null,
        date: daysAgo(today, spec.daysAgo),
        payee: l.payee,
        adjustment: null,
      }))
      const created = at(today, spec.daysAgo)
      const decided = at(today, Math.max(spec.daysAgo - 1, 0), 14)
      const [row] = await db
        .insert(paymentRequests)
        .values({
          code: `YC-${String(++n).padStart(4, '0')}`,
          status: spec.status,
          facilityId: spec.facility === 'both' ? null : (state.facilityIds[spec.facility] ?? null),
          title: spec.title,
          note: spec.note ?? '',
          amount: lines.reduce((s, l) => s + l.amount, 0),
          payee: lines[0].payee.name,
          data: { lines },
          returnReason: spec.returnReason ?? '',
          createdBy: creator,
          approvedBy: spec.status === 'approved' || spec.status === 'paid' ? approver : null,
          approvedAt: spec.status === 'approved' || spec.status === 'paid' ? decided : null,
          paidBy: spec.status === 'paid' ? approver : null,
          paidAt: spec.status === 'paid' ? at(today, Math.max(spec.daysAgo - 2, 0), 16) : null,
          createdAt: created,
          updatedAt: decided,
        })
        .returning()
      const events: { action: string; actorId: string; note: string; createdAt: Date }[] = [
        { action: 'created', actorId: creator, note: '', createdAt: created },
      ]
      if (spec.status === 'returned')
        events.push({ action: 'returned', actorId: approver, note: spec.returnReason ?? '', createdAt: decided })
      if (spec.status === 'approved' || spec.status === 'paid')
        events.push({ action: 'approved', actorId: approver, note: '', createdAt: decided })
      if (spec.status === 'paid')
        events.push({
          action: 'paid',
          actorId: approver,
          note: '',
          createdAt: at(today, Math.max(spec.daysAgo - 2, 0), 16),
        })
      await db.insert(paymentRequestEvents).values(events.map((e) => ({ ...e, requestId: row.id })))
      if (spec.status === 'paid')
        paid = { id: row.id, code: row.code, amount: row.amount, on: daysAgo(today, spec.daysAgo - 2) }
    }

    // Quỹ kế toán: nạp, rút nhập tay và dòng chi cho phiếu đã chi; số dư luôn dương.
    await db.insert(financeCashEntries).values([
      {
        kind: 'topup',
        amount: 20_000_000,
        occurredOn: daysAgo(today, 30),
        note: 'Nạp quỹ đầu tháng',
        createdBy: approver,
      },
      { kind: 'topup', amount: 10_000_000, occurredOn: daysAgo(today, 14), note: 'Nạp bổ sung', createdBy: approver },
      {
        kind: 'withdraw',
        amount: 3_000_000,
        occurredOn: daysAgo(today, 9),
        note: 'Rút nộp ngân hàng',
        createdBy: approver,
      },
      ...(paid
        ? [
            {
              kind: 'payment' as const,
              amount: paid.amount,
              occurredOn: paid.on,
              note: '',
              requestId: paid.id,
              requestCode: paid.code,
              createdBy: approver,
            },
          ]
        : []),
    ])
  },
}
