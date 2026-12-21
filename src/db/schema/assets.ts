import type { AssetGroup } from '@/domain/asset-labels'
import type { AssetStatus } from '@/domain/statuses'
import { sql } from 'drizzle-orm'
import { type AnyPgColumn, boolean, check, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { facilities } from './facilities'

/** Loại tài sản / vật tư, phân theo 2 kiểu quản lý (asset | stock). */
export const assetCategories = pgTable(
  'asset_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull().unique(),
    group: text('group').$type<AssetGroup>().notNull(),
    codePrefix: text('code_prefix').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('asset_categories_group_check', sql`${t.group} in ('asset','stock')`)],
).enableRLS()

/** Danh mục mẫu chuẩn (tài sản gì, hãng gì, model gì) dùng chung khi mua hàng và tạo tài sản. */
export const assetModels = pgTable('asset_models', {
  id: uuid('id').primaryKey().defaultRandom(),
  categoryId: uuid('category_id')
    .notNull()
    .references(() => assetCategories.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  brand: text('brand').notNull().default(''),
  model: text('model').notNull().default(''),
  unit: text('unit').notNull().default('cái'),
  defaultPrice: integer('default_price').notNull().default(0),
  note: text('note').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

export const assets = pgTable('assets', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  brand: text('brand').notNull().default(''),
  model: text('model').notNull().default(''),
  category: text('category').notNull().default(''),
  categoryId: uuid('category_id').references(() => assetCategories.id, { onDelete: 'set null' }),
  modelId: uuid('model_id').references(() => assetModels.id, { onDelete: 'set null' }),
  value: integer('value').notNull().default(0),
  condition: text('condition').notNull().default('Tốt'), // = ASSET_CONDITION.good (db chỉ import type từ domain)
  locationKind: text('location_kind').notNull(), // room | common | warehouse | unassigned
  locationId: uuid('location_id').notNull(), // room: id phòng; common/warehouse/unassigned: id cơ sở
  locationNote: text('location_note').notNull().default(''),
  /** Ghi chú tự do của nhân viên về tài sản (tình trạng, lưu ý sử dụng, bảo hành…). */
  note: text('note').notNull().default(''),
  facilityId: uuid('facility_id')
    .notNull()
    .references(() => facilities.id),
  purchaseId: uuid('purchase_id'),
  replacedAssetId: uuid('replaced_asset_id').references((): AnyPgColumn => assets.id, { onDelete: 'set null' }),
  status: text('status').$type<AssetStatus>().notNull().default('in_use'),
  searchText: text('search_text').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

export const assetMoves = pgTable('asset_moves', {
  id: uuid('id').primaryKey().defaultRandom(),
  assetId: uuid('asset_id')
    .notNull()
    .references(() => assets.id, { onDelete: 'cascade' }),
  fromKind: text('from_kind').notNull(),
  fromId: uuid('from_id').notNull(),
  toKind: text('to_kind').notNull(),
  toId: uuid('to_id').notNull(),
  movedAt: timestamp('moved_at', { withTimezone: true }).notNull().defaultNow(),
  movedBy: uuid('moved_by'),
  reason: text('reason').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(false),
}).enableRLS()
