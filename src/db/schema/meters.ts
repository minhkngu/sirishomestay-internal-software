import { sql } from 'drizzle-orm'
import { boolean, date, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { rooms } from './facilities'
import { feeTypes } from './fees'
import { leaseFeeSnapshots } from './contracts'

export const meters = pgTable('meters', {
  id: uuid('id').primaryKey().defaultRandom(),
  roomId: uuid('room_id')
    .notNull()
    .references(() => rooms.id),
  utility: text('utility').notNull(),
  /** Tên đồng hồ trong phòng (Điện, Nước, Máy giặt...), hiện ở mọi nơi chọn hoặc liệt kê đồng hồ. */
  name: text('name').notNull().default(''),
  /** Mã định danh tự sinh, duy nhất toàn hệ thống: DH-<mã toà>-<mã phòng>-<số thứ tự trong phòng>. */
  code: text('code').unique(),
  feeTypeId: uuid('fee_type_id').references(() => feeTypes.id), // electric | water
  serial: text('serial'),
  installedOn: date('installed_on', { mode: 'string' }).notNull(),
  startReading: integer('start_reading').notNull().default(0),
  removedOn: date('removed_on', { mode: 'string' }),
  finalReading: integer('final_reading'),
  /** Chỉ số cuối do nhân viên ước tính (công tơ hỏng, không đọc được), kèm lý do. */
  finalReadingEstimated: boolean('final_reading_estimated').notNull().default(false),
  estimateNote: text('estimate_note'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

export const meterReadings = pgTable(
  'meter_readings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    meterId: uuid('meter_id')
      .notNull()
      .references(() => meters.id, { onDelete: 'cascade' }),
    period: text('period').notNull(), // YYYY-MM
    // monthly: chỉ số ghi hằng tháng (duy nhất theo kỳ); handover: chỉ số chốt giữa tháng khi bàn giao/chuyển phòng (duy nhất theo ngày); termination: chỉ số chốt khi thanh lý, tính như một lần chốt trong tháng (không ràng buộc duy nhất)
    kind: text('kind').notNull().default('monthly'),
    readOn: date('read_on', { mode: 'string' }).notNull(),
    value: integer('value').notNull(),
    // Số đầu kỳ của lần ghi: tự điền bằng số cuối lần ghi trước lúc ghi, sửa riêng được; null = lấy theo lần ghi liền trước
    opening: integer('opening'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('meter_readings_monthly_unique')
      .on(t.meterId, t.period)
      .where(sql`${t.kind} = 'monthly'`),
    uniqueIndex('meter_readings_handover_unique')
      .on(t.meterId, t.readOn)
      .where(sql`${t.kind} = 'handover'`),
  ],
).enableRLS()

export const leaseFeeMeters = pgTable('lease_fee_meters', {
  leaseFeeId: uuid('lease_fee_id')
    .primaryKey()
    .references(() => leaseFeeSnapshots.id, { onDelete: 'cascade' }),
  meterId: uuid('meter_id')
    .notNull()
    .references(() => meters.id),
}).enableRLS()

/** Loại đồng hồ quản lý trong Cài đặt (Điện, Nước, Máy giặt...): tên và đơn vị; dùng để thêm đồng hồ và lọc chỉ số. */
export const meterTypes = pgTable(
  'meter_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    unit: text('unit').notNull().default(''),
    /** Điện, Nước có sẵn: không đổi tên, không xoá. */
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('meter_types_name_unique').on(sql`lower(${t.name})`)],
).enableRLS()
