import type { IncidentStatus } from '@/domain/statuses'
import { sql } from 'drizzle-orm'
import { boolean, index, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { assets } from './assets'
import { facilities, rooms } from './facilities'

export const incidents = pgTable(
  'incidents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facilityId: uuid('facility_id')
      .notNull()
      .references(() => facilities.id),
    roomId: uuid('room_id').references(() => rooms.id),
    /** Vị trí khu chung (Tầng 1, Hầm xe…) khi không gắn phòng. */
    locationArea: text('location_area').notNull().default(''),
    assetId: uuid('asset_id').references(() => assets.id),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    priority: text('priority').notNull().default('normal'), // low | normal | high
    status: text('status').$type<IncidentStatus>().notNull().default('new'),
    reportedBy: uuid('reported_by').notNull(),
    assigneeId: uuid('assignee_id'),
    cost: integer('cost'),
    chargeToTenant: boolean('charge_to_tenant').notNull().default(false),
    chargedOneOffId: uuid('charged_one_off_id'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('incidents_facility_idx').on(t.facilityId), index('incidents_asset_idx').on(t.assetId)],
).enableRLS()

/** Sự cố cũ gắn vào một sự cố để tham khảo (không ràng buộc nghiệp vụ). Xoá sự cố nào thì liên kết theo sự cố đó mất. */
export const incidentLinks = pgTable(
  'incident_links',
  {
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    relatedIncidentId: uuid('related_incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.incidentId, t.relatedIncidentId] }),
    index('incident_links_related_idx').on(t.relatedIncidentId),
  ],
).enableRLS()

/**
 * Trò chuyện (thread) trong một sự cố: nhân viên trao đổi, cập nhật tiến độ ngay trên sự cố.
 * `kind` = 'status' là dòng hệ thống ghi lúc đổi trạng thái. `photoIds` là ảnh của sự cố (incident_photo) đính kèm tin.
 * Xoá sự cố thì xoá cả thread.
 */
export const incidentComments = pgTable(
  'incident_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').notNull(),
    kind: text('kind').$type<'message' | 'status'>().notNull().default('message'),
    body: text('body').notNull(),
    mentionIds: uuid('mention_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Sự cố cũ được gắn vào tin để tham khảo. */
    incidentRefIds: uuid('incident_ref_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    photoIds: uuid('photo_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
  },
  (t) => [index('incident_comments_incident_idx').on(t.incidentId, t.createdAt)],
).enableRLS()

/** Lần cuối mỗi người mở thread của một sự cố; tin sau mốc này (của người khác) là tin chưa đọc. */
export const incidentThreadReads = pgTable(
  'incident_thread_reads',
  {
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.incidentId, t.userId] })],
).enableRLS()
