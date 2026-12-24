import { sql } from 'drizzle-orm'
import { check, date, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { facilities, rooms } from './facilities'

/**
 * Công việc do quản lý giao. `status`: todo | doing | done. `priority`: low | normal | high.
 * Người thực hiện và người theo dõi nằm ở `task_members`; người giao (`assigner_id`) chỉ tạo, muốn mở việc phải có tên trong đó.
 * `created_at` là ngày giao, chọn lùi được.
 * Nơi làm: một cơ sở, rồi các phòng hoặc khu chung ở `task_places`; `room_id` / `location_area` giữ vị trí đầu tiên.
 */
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    assignerId: uuid('assigner_id').notNull(),
    dueOn: date('due_on', { mode: 'string' }),
    priority: text('priority').notNull().default('normal'),
    status: text('status').notNull().default('todo'),
    facilityId: uuid('facility_id').references(() => facilities.id),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    locationArea: text('location_area').notNull().default(''),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    /** Lúc nhập thật (`created_at` là ngày giao, chọn lùi được). */
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tasks_assigner_idx').on(t.assignerId)],
).enableRLS()

/** Trao đổi trong một công việc. `kind` = 'status' là dòng hệ thống ghi lúc đổi trạng thái. */
export const taskComments = pgTable(
  'task_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').notNull(),
    kind: text('kind').$type<'message' | 'status'>().notNull().default('message'),
    body: text('body').notNull().default(''),
    mentionIds: uuid('mention_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Ảnh của công việc (task_photo) đính kèm tin. */
    photoIds: uuid('photo_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('task_comments_task_idx').on(t.taskId)],
).enableRLS()

/**
 * Người tham gia công việc, mỗi người một vai trò: `assignee` (thực hiện, sửa như admin),
 * `follower` (theo dõi, chỉ xem và trao đổi).
 */
export const taskMembers = pgTable(
  'task_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    role: text('role').$type<'assignee' | 'follower'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('task_members_task_user_unique').on(t.taskId, t.userId),
    index('task_members_user_idx').on(t.userId),
    check('task_members_role_check', sql`${t.role} in ('assignee','follower')`),
  ],
).enableRLS()

/** Các vị trí của một công việc trong cùng một cơ sở, mỗi vị trí tick xong riêng. */
export const taskPlaces = pgTable(
  'task_places',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'cascade' }),
    /** Vị trí khu chung khi không gắn phòng. */
    locationArea: text('location_area').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    doneAt: timestamp('done_at', { withTimezone: true }),
    doneBy: uuid('done_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('task_places_task_idx').on(t.taskId),
    check('task_places_target_check', sql`${t.roomId} is not null or ${t.locationArea} <> ''`),
  ],
).enableRLS()
