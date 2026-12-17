import type { IntervalUnit, ScheduleMode } from '@/domain/maintenance'
import { boolean, date, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { assets } from './assets'
import { facilities, rooms } from './facilities'

/** Việc bảo trì, vệ sinh định kỳ của một toà (roomId trống), một phòng, hoặc một thiết bị hạ tầng (assetId). */
export const maintenanceJobs = pgTable(
  'maintenance_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    facilityId: uuid('facility_id')
      .notNull()
      .references(() => facilities.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'cascade' }),
    /** Việc áp dụng cho nhiều phòng (từ 2 phòng); một phòng dùng roomId, trống cả hai là cả toà. */
    roomIds: uuid('room_ids').array().notNull().default([]),
    assetId: uuid('asset_id').references(() => assets.id, { onDelete: 'set null' }),
    intervalValue: integer('interval_value').notNull(),
    intervalUnit: text('interval_unit').$type<IntervalUnit>().notNull(),
    scheduleMode: text('schedule_mode').$type<ScheduleMode>().notNull(),
    anchorDate: date('anchor_date', { mode: 'string' }).notNull(),
    note: text('note').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    /** Hạn kế tiếp, tính sẵn để lọc và nhắc việc nhanh. */
    nextDueOn: date('next_due_on', { mode: 'string' }).notNull(),
    createdBy: uuid('created_by').notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('maintenance_jobs_facility_idx').on(t.facilityId),
    index('maintenance_jobs_asset_idx').on(t.assetId),
    index('maintenance_jobs_due_idx').on(t.isActive, t.nextDueOn),
  ],
).enableRLS()

/** Một lần làm việc định kỳ. Người làm bên ngoài nằm ở contact_links (maintenance_log); ảnh xác minh ở files (maintenance_log_photo). */
export const maintenanceLogs = pgTable(
  'maintenance_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => maintenanceJobs.id, { onDelete: 'cascade' }),
    doneOn: date('done_on', { mode: 'string' }).notNull(),
    doneByUserId: uuid('done_by_user_id'),
    /** Các phòng đã làm xong trong lần này. */
    roomIds: uuid('room_ids').array().notNull().default([]),
    cost: integer('cost'),
    note: text('note').notNull().default(''),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('maintenance_logs_job_idx').on(t.jobId, t.doneOn)],
).enableRLS()
