import type { PurchaseEventType, PurchaseState } from '@/domain/purchase'
import { date, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { assets } from './assets'

/** Món hàng đang mua: tài sản được tạo trước, tiền và nhập kho theo dõi ở đây. */
export const assetPurchases = pgTable('asset_purchases', {
  assetId: uuid('asset_id')
    .primaryKey()
    .references(() => assets.id, { onDelete: 'cascade' }),
  quantity: integer('quantity').notNull().default(1),
  expectedPrice: integer('expected_price').notNull().default(0),
  state: text('state').$type<PurchaseState>().notNull().default('ordered'),
  receivedOn: date('received_on', { mode: 'string' }),
  receivedBy: uuid('received_by'),
  note: text('note').notNull().default(''),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Dòng thời gian mua hàng của từng tài sản. Số tiền gốc nằm ở giao dịch quỹ; cột amount chỉ để hiển thị. */
export const assetPurchaseEvents = pgTable(
  'asset_purchase_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    type: text('type').$type<PurchaseEventType>().notNull(),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    amount: integer('amount'),
    cashTransactionId: uuid('cash_transaction_id'),
    actorId: uuid('actor_id').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('asset_purchase_events_asset_idx').on(t.assetId, t.occurredOn)],
)
