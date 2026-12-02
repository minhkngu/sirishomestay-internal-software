import type { AssetGroup } from '@/domain/asset-labels'
import type { PurchaseEventType, PurchaseState } from '@/domain/purchase'
import { sql } from 'drizzle-orm'
import { check, date, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { assetCategories, assetModels, assets } from './assets'
import { facilities } from './facilities'

/** Lô mua hàng 1-N: đặt theo mẫu chuẩn hoặc tài sản lẻ; nhập kho sẽ sinh N tài sản hoặc cộng +N vật tư. */
export const purchases = pgTable(
  'purchases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull().unique(),
    facilityId: uuid('facility_id')
      .notNull()
      .references(() => facilities.id),
    modelId: uuid('model_id').references(() => assetModels.id, { onDelete: 'set null' }),
    categoryId: uuid('category_id').references(() => assetCategories.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    brand: text('brand').notNull().default(''),
    model: text('model').notNull().default(''),
    trackingGroup: text('tracking_group').$type<AssetGroup>().notNull().default('room_asset'),
    quantity: integer('quantity').notNull().default(1),
    expectedPrice: integer('expected_price').notNull().default(0),
    state: text('state').$type<PurchaseState>().notNull().default('ordered'),
    receivedOn: date('received_on', { mode: 'string' }),
    receivedBy: uuid('received_by'),
    stockItemId: uuid('stock_item_id'),
    note: text('note').notNull().default(''),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('purchases_quantity_check', sql`${t.quantity} >= 1`),
    check('purchases_group_check', sql`${t.trackingGroup} in ('room_asset','infrastructure','stock')`),
  ],
)

/** Dòng thời gian lô mua hàng. */
export const purchaseEvents = pgTable(
  'purchase_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    purchaseId: uuid('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'cascade' }),
    type: text('type').$type<PurchaseEventType>().notNull(),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    amount: integer('amount'),
    cashTransactionId: uuid('cash_transaction_id'),
    actorId: uuid('actor_id').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('purchase_events_purchase_idx').on(t.purchaseId, t.occurredOn)],
)

/** Bảng cũ 1-1: giữ tạm trong quá trình chuyển sang `purchases` (Task 4 gỡ bỏ sau khi migrate xong). */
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

/** Dòng thời gian mua hàng cũ. */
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
