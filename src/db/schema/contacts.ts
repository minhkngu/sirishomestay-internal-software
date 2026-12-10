import type { ContactLinkEntity } from '@/domain/contact-links'
import { boolean, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { facilities } from './facilities'

/** Danh bạ thợ, nhà cung cấp, đối tác. facilityId trống = phục vụ mọi cơ sở. */
export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    phone2: text('phone2').notNull().default(''),
    group: text('group').notNull().default('other'),
    note: text('note').notNull().default(''),
    /** Tài khoản nhận tiền, để tự điền khi lập phiếu thanh toán. */
    bankName: text('bank_name').notNull().default(''),
    bankAccount: text('bank_account').notNull().default(''),
    bankAccountName: text('bank_account_name').notNull().default(''),
    facilityId: uuid('facility_id').references(() => facilities.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('contacts_group_idx').on(t.group)],
).enableRLS()

/** Liên kết đa hình: liên hệ ↔ sự cố / món mua hàng / lần làm việc định kỳ. Không có khoá ngoại tới bảng thực thể (tránh phụ thuộc ngược tầng). */
export const contactLinks = pgTable(
  'contact_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').$type<ContactLinkEntity>().notNull(),
    entityId: uuid('entity_id').notNull(),
    role: text('role').notNull().default(''),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('contact_links_unique').on(t.contactId, t.entityType, t.entityId),
    index('contact_links_entity_idx').on(t.entityType, t.entityId),
  ],
).enableRLS()
