import { sql } from 'drizzle-orm'
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const telegramGroups = pgTable(
  'telegram_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    botUsername: text('bot_username').notNull().default('sirispms_bot'),
    chatId: text('chat_id').notNull(),
    messageThreadId: integer('message_thread_id'),
    title: text('title').notNull(),
    chatType: text('chat_type').notNull().default('supergroup'),
    isActive: boolean('is_active').notNull().default(true),
    /** Cho phép chuyển tiếp, sao chép, lưu tin bot gửi vào nơi này. Mặc định chặn (protect_content). */
    allowForward: boolean('allow_forward').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('telegram_groups_chat_thread_uidx').on(t.botUsername, t.chatId, sql`coalesce(${t.messageThreadId}, 0)`),
  ],
).enableRLS()

export const telegramNotificationRules = pgTable(
  'telegram_notification_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    eventType: text('event_type').notNull(),
    /** Nhóm hoặc topic nhận tin; để trống khi quy tắc chỉ gửi cho người (`userIds`). */
    groupId: uuid('group_id').references(() => telegramGroups.id, { onDelete: 'cascade' }),
    /** Người nhận tin riêng (đã liên kết Telegram), gửi thêm hoặc thay cho nhóm. */
    userIds: jsonb('user_ids').$type<string[]>().notNull().default([]),
    facilityIds: jsonb('facility_ids').$type<string[]>().notNull().default([]),
    enabled: boolean('enabled').notNull().default(true),
    scheduleTime: text('schedule_time'),
    scheduleDate: text('schedule_date'),
    scheduleDays: jsonb('schedule_days').$type<number[] | null>(),
    messageTemplate: text('message_template'),
    lastSentDate: text('last_sent_date'),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('telegram_notification_rules_event_enabled_idx').on(t.eventType, t.enabled),
    index('telegram_notification_rules_group_idx').on(t.groupId),
  ],
).enableRLS()

/** Một lần gửi tin theo một quy tắc. Không lưu nội dung, ảnh hay mã chat. */
export const telegramDeliveries = pgTable(
  'telegram_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    operationId: uuid('operation_id'),
    eventType: text('event_type').notNull(),
    ruleId: uuid('rule_id'),
    facilityId: uuid('facility_id'),
    attempted: integer('attempted').notNull(),
    sent: integer('sent').notNull(),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('telegram_deliveries_operation_idx').on(t.operationId),
    index('telegram_deliveries_created_idx').on(t.createdAt),
  ],
).enableRLS()
