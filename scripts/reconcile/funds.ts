/**
 * Đối soát đọc song song ba sổ (đề án, đầu việc 15): giao dịch theo hợp đồng, quỹ kế toán, quỹ tiền mặt vận hành.
 * Chỉ đọc, không sửa hay gộp sổ nào. Ngày của một biến động là ngày ghi giao dịch gốc.
 */
import { inArray } from 'drizzle-orm'
import { expenses, hrSalaryAdvances, tenantWalletEntries } from '../../src/db'
import type { DB } from '../../src/db/client'
import type { AccessContext } from '../../src/domain/access'
import { VN_TIME_ZONE } from '../../src/domain/dates'
import { getFinanceCash, listCashbook } from '../../src/modules/cashbook'
import { FINANCE_CASH_ORPHAN_NOTE, signedFinanceCash } from '../../src/modules/cashbook/domain/finance-cash'
import { COUNTED_ADVANCE_STATUSES } from '../../src/modules/hr-payroll/domain/advance-status'
import { isLump, listRequests, writesExpense } from '../../src/modules/payments'
import { listAuditLogs } from '../../src/modules/platform'
import { listCashFundOverview } from '../../src/modules/short-term'
import { fundDeltaForTransaction } from '../../src/modules/short-term/domain/cash-fund'

export type ReconcilePeriod = { from: string; to: string }
export type FundTotals = { opening: number; in: number; out: number; closing: number }
export type Mismatch = {
  date: string
  source: string
  document: string
  amount: number
  reason: string
  handler: 'Kế toán' | 'Nhân sự' | 'Vận hành'
}
export type SeparateRow = { date: string; document: string; amount: number; note: string }
export type SeparateList = { total: number; rows: SeparateRow[] }

const MONEY_ENTITIES = [
  'expense',
  'payment',
  'deposit_entry',
  'finance_cash_entry',
  'short_term_cash_transaction',
  'short_term_guest_credit',
  'wallet',
]
const WALLET_REUSE = ['use_invoice', 'use_termination', 'carry_surplus'] as const

const dayVN = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: VN_TIME_ZONE }).format(at)
const short = (id: string) => id.slice(0, 8)
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0)
const listOf = (rows: SeparateRow[]): SeparateList => ({ total: sum(rows.map((r) => r.amount)), rows })

/** Đầu kỳ + vào − ra = cuối kỳ, từ các biến động có dấu. */
function totalsOf(moves: { date: string; delta: number }[], { from, to }: ReconcilePeriod): FundTotals {
  const inPeriod = moves.filter((m) => m.date >= from && m.date <= to)
  const opening = sum(moves.filter((m) => m.date < from).map((m) => m.delta))
  const moneyIn = sum(inPeriod.filter((m) => m.delta > 0).map((m) => m.delta))
  const moneyOut = sum(inPeriod.filter((m) => m.delta < 0).map((m) => -m.delta))
  return { opening, in: moneyIn, out: moneyOut, closing: opening + moneyIn - moneyOut }
}

export async function reconcileFunds(db: DB, ctx: AccessContext, period: ReconcilePeriod) {
  if (!ctx.isAdmin) throw new Error('Đối soát cần tài khoản quản trị để thấy đủ ba sổ')
  const within = (date: string) => date >= period.from && date <= period.to

  const [contract, finance, operating, requests] = await Promise.all([
    listCashbook(db, ctx),
    getFinanceCash(db, ctx),
    listCashFundOverview(db, ctx),
    listRequests(db, ctx),
  ])
  const requestIds = requests.map((r) => r.id)
  const financeRequestIds = finance.rows.flatMap((r) => (r.requestId ? [r.requestId] : []))
  const advanceIds = finance.rows.flatMap((r) => (r.advanceId ? [r.advanceId] : []))
  const linkIds = [...new Set([...requestIds, ...financeRequestIds])]
  const [linked, advances, wallet] = await Promise.all([
    linkIds.length ? db.select().from(expenses).where(inArray(expenses.paymentRequestId, linkIds)) : [],
    advanceIds.length ? db.select().from(hrSalaryAdvances).where(inArray(hrSalaryAdvances.id, advanceIds)) : [],
    db
      .select()
      .from(tenantWalletEntries)
      .where(inArray(tenantWalletEntries.kind, [...WALLET_REUSE])),
  ])

  const mismatches: Mismatch[] = []
  const reversals: SeparateRow[] = []
  const report = (m: Mismatch) => {
    if (within(m.date)) mismatches.push(m)
  }

  // Phiếu đề nghị chi: khoản đã ghi Thu chi và tiền đã trừ Quỹ kế toán phải khớp số trên phiếu.
  for (const request of requests) {
    const spent = finance.rows.filter((r) => r.requestId === request.id)
    const written = linked.filter((e) => e.paymentRequestId === request.id)
    const date = spent[0]?.occurredOn ?? written[0]?.date ?? (request.paidAt ? dayVN(request.paidAt) : '')
    const paid = sum(spent.map((r) => r.amount))
    const base = { date, source: 'Đề nghị chi', document: request.code, handler: 'Kế toán' as const }
    if (request.status !== 'paid') {
      if (paid > 0) report({ ...base, amount: paid, reason: 'Phiếu chưa ở trạng thái đã chi mà Quỹ kế toán đã trừ' })
      continue
    }
    const { lines, lumpSum } = request.data
    const lump = isLump(request.data)
    const expected = lump ? lumpSum! : sum(lines.filter((l) => writesExpense(l.type)).map((l) => l.amount))
    const total = sum(written.map((e) => e.amount))
    if (total !== expected) {
      report({
        ...base,
        amount: Math.abs(expected - total),
        reason: `Thu chi của phiếu ghi ${total}, phiếu có ${expected}`,
      })
      continue
    }
    // Phần quỹ trừ thêm ngoài khoản chi tiền mặt chỉ có thể là mua hàng hoặc hoàn ứng trên phiếu.
    const extra = paid - sum(written.filter((e) => e.method === 'cash').map((e) => e.amount))
    const cap = lump ? 0 : sum(lines.filter((l) => !writesExpense(l.type)).map((l) => l.amount))
    if (extra < 0) report({ ...base, amount: -extra, reason: 'Khoản chi tiền mặt chưa trừ đủ ở Quỹ kế toán' })
    else if (extra > cap) report({ ...base, amount: extra - cap, reason: 'Quỹ kế toán trừ nhiều hơn khoản trên phiếu' })
  }

  // Dòng trừ quỹ không còn phiếu.
  for (const row of finance.rows) {
    if (!row.requestId || requestIds.includes(row.requestId)) continue
    const document = row.requestCode ?? short(row.requestId)
    if (row.note.startsWith(FINANCE_CASH_ORPHAN_NOTE)) {
      if (within(row.occurredOn)) reversals.push({ date: row.occurredOn, document, amount: row.amount, note: row.note })
    } else
      report({
        date: row.occurredOn,
        source: 'Quỹ kế toán',
        document,
        amount: row.amount,
        reason: 'Dòng chi không còn phiếu đề nghị chi',
        handler: 'Kế toán',
      })
  }

  // Ứng lương chi từ Quỹ kế toán phải còn khoản ứng tiền mặt cùng số.
  for (const row of finance.rows) {
    if (!row.advanceId) continue
    const advance = advances.find((a) => a.id === row.advanceId)
    const base = {
      date: row.occurredOn,
      source: 'Ứng lương',
      document: short(row.advanceId),
      handler: 'Nhân sự' as const,
    }
    if (!advance) report({ ...base, amount: row.amount, reason: 'Quỹ kế toán đã trừ nhưng không còn khoản ứng' })
    else if (Number(advance.amount) !== row.amount)
      report({ ...base, amount: Math.abs(Number(advance.amount) - row.amount), reason: 'Số trừ quỹ khác số khoản ứng' })
    else if (advance.method !== 'cash' || !(COUNTED_ADVANCE_STATUSES as readonly string[]).includes(advance.status))
      report({ ...base, amount: row.amount, reason: 'Khoản ứng không còn là khoản đã chi tiền mặt' })
  }

  // Cùng một sự cố vừa chi qua phiếu vừa chi từ quỹ vận hành: cần người xem lại, có thể là hai lần chi.
  for (const request of requests) {
    if (request.status !== 'paid') continue
    for (const line of request.data.lines) {
      if (line.type !== 'incident' || !line.sourceId) continue
      for (const tx of operating.transactions.filter((t) => t.incidentId === line.sourceId))
        report({
          date: tx.occurredOn,
          source: 'Sự cố',
          document: request.code,
          amount: tx.amount,
          reason: 'Sự cố đã chi qua phiếu và cũng có khoản chi ở quỹ tiền mặt, kiểm xem có ghi hai lần',
          handler: 'Vận hành',
        })
    }
  }

  const financeMoves = finance.rows.map((r) => ({ date: r.occurredOn, delta: signedFinanceCash(r.kind, r.amount) }))
  const operatingMoves = operating.transactions.map((t) => ({ date: t.occurredOn, delta: fundDeltaForTransaction(t) }))
  const contractMoves = contract.rows
    .filter((r) => r.counted)
    .map((r) => ({ date: r.date, delta: r.direction === 'out' ? -Math.abs(r.amount) : r.amount }))

  // Cộng từng chứng từ phải ra đúng số dư các màn đang hiện.
  for (const [source, moves, balance] of [
    ['Quỹ kế toán', financeMoves, finance.balance],
    ['Quỹ tiền mặt', operatingMoves, operating.summary.currentBalance],
  ] as const) {
    const total = sum(moves.map((m) => m.delta))
    if (total !== balance)
      mismatches.push({
        date: period.to,
        source,
        document: 'Số dư',
        amount: Math.abs(balance - total),
        reason: `Cộng chứng từ ra ${total}, màn hiện ${balance}`,
        handler: 'Kế toán',
      })
  }

  const logs = await Promise.all(MONEY_ENTITIES.map((entity) => listAuditLogs(db, ctx, { entity, all: true })))
  for (const log of logs.flat()) {
    const date = dayVN(log.createdAt)
    if (log.action === 'delete' && within(date))
      reversals.push({ date, document: log.entityId ? short(log.entityId) : log.entity, amount: 0, note: log.summary })
  }

  const operatingRows = operating.transactions.filter((t) => t.occurredOn <= period.to)
  const row = (t: (typeof operatingRows)[number], amount = t.amount): SeparateRow => ({
    date: t.occurredOn,
    document: short(t.id),
    amount,
    note: t.note,
  })

  return {
    period,
    funds: {
      contract: totalsOf(contractMoves, period),
      finance: totalsOf(financeMoves, period),
      operating: totalsOf(operatingMoves, period),
    },
    mismatches,
    separate: {
      walletReuse: listOf(
        wallet
          .filter((w) => within(w.date))
          .map((w) => ({ date: w.date, document: short(w.id), amount: Math.abs(w.amount), note: w.note })),
      ),
      internalTransfers: listOf([
        ...finance.rows
          .filter((r) => (r.kind === 'topup' || r.kind === 'withdraw') && within(r.occurredOn))
          .map((r) => ({ date: r.occurredOn, document: short(r.id), amount: r.amount, note: r.note })),
        ...operatingRows
          .filter((t) => (t.kind === 'fund_topup' || t.kind === 'fund_withdraw') && within(t.occurredOn))
          .map((t) => row(t)),
      ]),
      inBox: listOf(operatingRows.filter((t) => t.kind === 'cash_in' && t.fundStatus === 'in_box').map((t) => row(t))),
      changeDue: listOf(
        operatingRows
          .filter((t) => t.kind === 'cash_in' && t.changeDueAmount > 0 && !t.changeReturnedAt)
          .map((t) => row(t, t.changeDueAmount)),
      ),
      staffAdvances: listOf(
        operatingRows.filter((t) => t.kind === 'staff_advance' && !t.reimbursedAt).map((t) => row(t)),
      ),
      reversals: listOf(reversals),
    },
  }
}

export type ReconcileReport = Awaited<ReturnType<typeof reconcileFunds>>
