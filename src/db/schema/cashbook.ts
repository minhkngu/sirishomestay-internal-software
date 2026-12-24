import { sql } from 'drizzle-orm'
import { bigint, boolean, check, date, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { facilities, rooms } from './facilities'

/** Khoản chi của cơ sở: sửa chữa, điện nước, lương, khác. */
export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Trống là khoản chi chung, không thuộc cơ sở nào: chỉ quản trị viên và người xem được tất cả toà thấy. */
    facilityId: uuid('facility_id').references(() => facilities.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    category: text('category').notNull(), // repair | utility | salary | other
    date: date('date', { mode: 'string' }).notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    method: text('method').notNull(), // cash | transfer | other
    payee: text('payee').notNull().default(''),
    note: text('note').notNull().default(''),
    paymentRequestId: uuid('payment_request_id'),
    createdBy: uuid('created_by').notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('expenses_facility_idx').on(t.facilityId),
    index('expenses_date_idx').on(t.date),
    index('expenses_payment_request_idx').on(t.paymentRequestId),
  ],
).enableRLS()

/**
 * Sổ tiền mặt của bộ phận tài chính, dùng để chi phiếu thanh toán (tách với quỹ tiền mặt ngắn hạn).
 * Số dư = nạp - rút - chi; không lưu số dư. `request_id` không có khoá ngoại vì `cashbook` ở tầng thấp hơn `payments`.
 */
export const financeCashEntries = pgTable(
  'finance_cash_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').$type<'topup' | 'withdraw' | 'payment' | 'advance'>().notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    note: text('note').notNull().default(''),
    requestId: uuid('request_id'),
    requestCode: text('request_code'),
    /** Khoản ứng lương đã chi bằng tiền của sổ này; không có khoá ngoại vì `cashbook` cùng tầng với `hr-payroll`. */
    advanceId: uuid('advance_id'),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('finance_cash_entries_kind_check', sql`${t.kind} in ('topup','withdraw','payment','advance')`),
    check('finance_cash_entries_amount_check', sql`${t.amount} > 0`),
    check('finance_cash_entries_request_check', sql`(${t.kind} = 'payment') = (${t.requestId} is not null)`),
    check('finance_cash_entries_advance_check', sql`(${t.kind} = 'advance') = (${t.advanceId} is not null)`),
    uniqueIndex('finance_cash_entries_advance_unique').on(t.advanceId),
    index('finance_cash_entries_occurred_idx').on(t.occurredOn, t.createdAt),
    index('finance_cash_entries_request_idx').on(t.requestId),
  ],
).enableRLS()
