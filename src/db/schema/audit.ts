import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id'),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    summary: text('summary').notNull().default(''),
    entityId: uuid('entity_id'),
    facilityId: uuid('facility_id'),
    /** Mã thao tác, chung cho mọi dòng và lần gửi tin của một lần xác nhận. */
    operationId: uuid('operation_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('audit_logs_operation_idx').on(t.operationId)],
).enableRLS()
