import { and, asc, eq, inArray, lt } from 'drizzle-orm'
import {
  expenses,
  facilities,
  housekeepingTasks,
  invoiceLines,
  invoices,
  payments,
  rooms,
  shortTermCashTransactions,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import { addDays } from '@/domain/dates'
import { ensureRecurringTasks } from '@/modules/short-term'
import {
  formatCustomScheduledMessage,
  formatFinanceDailySummaryMessage,
  formatHousekeepingDigestMessage,
  type TelegramScheduledEventType,
} from '@/lib/telegram/notifications'

const HK_STATUS_LABEL: Record<string, string> = {
  pending: 'Chờ dọn',
  done: 'Đã dọn',
  declined: 'Khách từ chối',
}

export async function buildScheduledTelegramDigest(
  db: DB,
  opts: {
    eventType: TelegramScheduledEventType
    facilityIds: string[]
    today: string
    skipIfEmpty?: boolean
    customTemplate?: string | null
    scheduleTime?: string | null
  },
): Promise<{ text: string } | null> {
  if (opts.eventType === 'custom_scheduled') {
    return formatCustomScheduledMessage({
      date: opts.today,
      scheduleTime: opts.scheduleTime,
      messageTemplate: opts.customTemplate,
    })
  }
  if (opts.eventType === 'housekeeping_today' || opts.eventType === 'housekeeping_tomorrow') {
    const targetDate = opts.eventType === 'housekeeping_tomorrow' ? addDays(opts.today, 1) : opts.today
    const conds = [eq(housekeepingTasks.scheduledDate, targetDate)]
    if (opts.facilityIds.length > 0) {
      conds.push(inArray(housekeepingTasks.facilityId, opts.facilityIds))
    }
    await ensureRecurringTasks(db, { today: opts.today })
    const rows = await db
      .select({
        roomCode: rooms.code,
        facilityName: facilities.name,
        source: housekeepingTasks.source,
        status: housekeepingTasks.status,
        note: housekeepingTasks.note,
        assigneeName: userProfiles.fullName,
      })
      .from(housekeepingTasks)
      .innerJoin(rooms, eq(rooms.id, housekeepingTasks.roomId))
      .innerJoin(facilities, eq(facilities.id, housekeepingTasks.facilityId))
      .leftJoin(userProfiles, eq(userProfiles.id, housekeepingTasks.assignedTo))
      .where(and(...conds))
      .orderBy(asc(housekeepingTasks.sortOrder), asc(rooms.code))

    if (rows.length === 0 && opts.skipIfEmpty) return null

    return formatHousekeepingDigestMessage({
      dayLabel: opts.eventType === 'housekeeping_tomorrow' ? 'ngày mai' : 'hôm nay',
      date: targetDate,
      tasks: rows.map((r) => ({
        roomCode: r.roomCode,
        facilityName: r.facilityName,
        taskTypeLabel: r.source === 'auto' ? 'Định kỳ' : 'Thủ công',
        assigneeName: r.assigneeName,
        statusLabel: HK_STATUS_LABEL[r.status] ?? r.status,
        note: r.note,
      })),
      customTemplate: opts.customTemplate,
    })
  }

  // finance_daily_summary
  const facFilter = opts.facilityIds.length > 0
  const [payRows, expRows, cashRows, overdueRows] = await Promise.all([
    db
      .select({ amount: payments.amount })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(
        and(eq(payments.paidOn, opts.today), ...(facFilter ? [inArray(invoices.facilityId, opts.facilityIds)] : [])),
      ),
    db
      .select({ amount: expenses.amount })
      .from(expenses)
      .where(
        and(eq(expenses.date, opts.today), ...(facFilter ? [inArray(expenses.facilityId, opts.facilityIds)] : [])),
      ),
    db
      .select({ kind: shortTermCashTransactions.kind, amount: shortTermCashTransactions.amount })
      .from(shortTermCashTransactions)
      .where(
        and(
          eq(shortTermCashTransactions.occurredOn, opts.today),
          ...(facFilter ? [inArray(shortTermCashTransactions.facilityId, opts.facilityIds)] : []),
        ),
      ),
    db
      .select({ id: invoices.id })
      .from(invoices)
      .where(
        and(
          eq(invoices.status, 'approved'),
          lt(invoices.dueDate, opts.today),
          ...(facFilter ? [inArray(invoices.facilityId, opts.facilityIds)] : []),
        ),
      ),
  ])

  let overdueDebt = 0
  if (overdueRows.length > 0) {
    const overdueIds = overdueRows.map((r) => r.id)
    const [lineTotals, paidTotals] = await Promise.all([
      db.select({ amount: invoiceLines.amount }).from(invoiceLines).where(inArray(invoiceLines.invoiceId, overdueIds)),
      db.select({ amount: payments.amount }).from(payments).where(inArray(payments.invoiceId, overdueIds)),
    ])
    const billed = lineTotals.reduce((s, r) => s + r.amount, 0)
    const paid = paidTotals.reduce((s, r) => s + r.amount, 0)
    overdueDebt = Math.max(0, billed - paid)
  }

  const invoiceCollected = payRows.reduce((s, r) => s + r.amount, 0)
  const longTermExpense = expRows.reduce((s, r) => s + r.amount, 0)
  let shortTermIn = 0
  let shortTermOut = 0
  for (const tx of cashRows) {
    if (tx.kind === 'cash_in' || tx.kind === 'fund_topup') shortTermIn += tx.amount
    else if (tx.kind === 'cash_out' || tx.kind === 'staff_advance') shortTermOut += tx.amount
  }

  return formatFinanceDailySummaryMessage({
    date: opts.today,
    invoiceCollected,
    invoicePaymentCount: payRows.length,
    longTermExpense,
    longTermExpenseCount: expRows.length,
    shortTermIn,
    shortTermOut,
    overdueDebt,
    customTemplate: opts.customTemplate,
  })
}
