// Kiểu dữ liệu dùng chung, không tạo phụ thuộc lúc chạy.
import type { BankAccount } from '@/domain/types'
import { sql } from 'drizzle-orm'
import { boolean, check, integer, jsonb, numeric, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

export const facilities = pgTable(
  'facilities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    address: text('address').notNull().default(''),
    note: text('note').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    expectedInvoiceDay: integer('expected_invoice_day').notNull().default(5),
    bankAccount: jsonb('bank_account').$type<BankAccount | null>(),
    commonLocations: jsonb('common_locations').$type<string[]>().notNull().default([]),
    /** Toạ độ dùng để chấm công theo vị trí; cùng có hoặc cùng trống. */
    latitude: numeric('latitude', { precision: 9, scale: 6 }),
    longitude: numeric('longitude', { precision: 9, scale: 6 }),
    /** Bán kính chấm công (mét); trống thì dùng mặc định trong Cài đặt. */
    checkinRadiusM: integer('checkin_radius_m'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('facilities_geo_pair_check', sql`(${t.latitude} is null) = (${t.longitude} is null)`),
    check(
      'facilities_geo_range_check',
      sql`${t.latitude} between -90 and 90 and ${t.longitude} between -180 and 180 or ${t.latitude} is null`,
    ),
    check(
      'facilities_checkin_radius_check',
      sql`${t.checkinRadiusM} is null or ${t.checkinRadiusM} between 20 and 2000`,
    ),
  ],
).enableRLS()

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facilityId: uuid('facility_id')
      .notNull()
      .references(() => facilities.id),
    code: text('code').notNull(),
    floor: text('floor'),
    roomType: text('room_type'),
    areaM2: numeric('area_m2'),
    listPrice: integer('list_price'),
    capacity: integer('capacity'),
    beds: integer('beds'),
    note: text('note').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('rooms_facility_code_unique').on(t.facilityId, t.code)],
).enableRLS()
