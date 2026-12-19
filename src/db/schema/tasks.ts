import { sql } from 'drizzle-orm'
import { check, date, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { facilities, rooms } from './facilities'

/**
 * Công việc do quản lý giao. `status`: todo | doing | done. `priority`: low | normal | high.
 * Người thực hiện và người theo dõi nằm ở `task_members`; người giao (`assigner_id`) luôn có quyền như người thực hiện.
 * Nơi làm: một cơ sở, rồi một phòng hoặc một vị trí khu chung (`location_area`) của cơ sở đó.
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
