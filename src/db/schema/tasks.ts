import { sql } from 'drizzle-orm'
import { date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { facilities } from './facilities'

/** Công việc do quản lý giao cho nhân viên. `status`: todo | doing | done. `priority`: low | normal | high. */
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    assignerId: uuid('assigner_id').notNull(),
    assigneeId: uuid('assignee_id').notNull(),
    dueOn: date('due_on', { mode: 'string' }),
    priority: text('priority').notNull().default('normal'),
    status: text('status').notNull().default('todo'),
    facilityId: uuid('facility_id').references(() => facilities.id),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tasks_assignee_idx').on(t.assigneeId), index('tasks_assigner_idx').on(t.assignerId)],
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
