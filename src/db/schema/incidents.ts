import type { IncidentStatus } from '@/domain/statuses'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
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
    status: text('status').$type<IncidentStatus>().notNull().default('in_progress'),
    reportedBy: uuid('reported_by').notNull(),
    /** Cột cũ (một người xử lý), mã không đọc ghi nữa: người tham gia nằm ở `incident_members`. */
    assigneeId: uuid('assignee_id'),
    dueOn: date('due_on', { mode: 'string' }),
    /** Lúc nhập thật (`created_at` là ngày báo, chọn lùi được). */
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    cost: integer('cost'),
    chargeToTenant: boolean('charge_to_tenant').notNull().default(false),
    chargedOneOffId: uuid('charged_one_off_id'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('incidents_facility_idx').on(t.facilityId), index('incidents_asset_idx').on(t.assetId)],
).enableRLS()

/**
 * Các vị trí của một sự cố trong cùng một toà (nhiều phòng, khu chung), mỗi vị trí tick xong riêng.
 * `incidents.room_id` / `location_area` giữ vị trí đầu tiên để các nơi cũ (lọc, lịch sử phòng) vẫn dùng được.
 * Xoá sự cố hoặc phòng thì xoá vị trí theo.
 */
export const incidentPlaces = pgTable(
  'incident_places',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'cascade' }),
    /** Vị trí khu chung khi không gắn phòng. */
    locationArea: text('location_area').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    doneAt: timestamp('done_at', { withTimezone: true }),
    doneBy: uuid('done_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('incident_places_incident_idx').on(t.incidentId),
    index('incident_places_room_idx').on(t.roomId),
    check('incident_places_target_check', sql`${t.roomId} is not null or ${t.locationArea} <> ''`),
  ],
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

/**
 * Người tham gia sự cố, mỗi người một vai: `assignee` (thực hiện), `follower` (theo dõi, chỉ xem và trao đổi).
 * Chỉ người có dòng ở đây mới mở được sự cố, kể cả quản trị viên.
 */
export const incidentMembers = pgTable(
  'incident_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    incidentId: uuid('incident_id')
      .notNull()
      .references(() => incidents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    role: text('role').$type<'assignee' | 'follower'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('incident_members_incident_user_unique').on(t.incidentId, t.userId),
    index('incident_members_user_idx').on(t.userId),
    check('incident_members_role_check', sql`${t.role} in ('assignee','follower')`),
  ],
).enableRLS()
