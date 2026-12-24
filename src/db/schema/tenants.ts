import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { ContactChannel } from '@/domain/contact-channel'
import { facilities } from './facilities'
import { userProfiles } from './users'

export const tenantKind = pgEnum('tenant_kind', ['foreign', 'vietnamese', 'company', 'unclassified'])

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: tenantKind('kind').notNull(),
    homeFacilityId: uuid('home_facility_id').references(() => facilities.id),
    /** Chỉ là gợi ý trùng, không còn là định danh: hai người có thể dùng chung một số. */
    phone: text('phone'),
    email: text('email'),
    /** Kênh nhắn tin ngoài số điện thoại (Zalo, OTA...) và nick/mã trên kênh đó. */
    contactChannel: text('contact_channel').$type<ContactChannel>(),
    contactHandle: text('contact_handle').notNull().default(''),
    note: text('note').notNull().default(''),
    fullName: text('full_name'),
    nationality: text('nationality'),
    passportNumber: text('passport_number'),
    passportExpiry: date('passport_expiry', { mode: 'string' }),
    visaType: text('visa_type'),
    visaExpiry: date('visa_expiry', { mode: 'string' }),
    idNumber: text('id_number'),
    idIssueDate: date('id_issue_date', { mode: 'string' }),
    idIssuePlace: text('id_issue_place'),
    dateOfBirth: date('date_of_birth', { mode: 'string' }),
    permanentAddress: text('permanent_address'),
    companyName: text('company_name'),
    taxCode: text('tax_code'),
    companyAddress: text('company_address'),
    representative: text('representative'),
    contactPerson: text('contact_person'),
    /** Hồ sơ tối thiểu (từ lượt ở) là needs_info; đủ để ký hợp đồng mới là complete. Loại unclassified luôn là needs_info (kiểm ở miền, không ở CHECK vì giá trị enum mới chưa dùng được cùng giao dịch migration). */
    profileStatus: text('profile_status').$type<'complete' | 'needs_info'>().notNull().default('complete'),
    isVisaFree: boolean('is_visa_free').notNull().default(false),
    /** Lưu trữ thay cho xoá khi hồ sơ còn liên kết lịch sử. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdVia: text('created_via').$type<'contract' | 'stay' | 'import' | 'backfill'>(),
    searchText: text('search_text').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('tenants_profile_status_check', sql`${t.profileStatus} in ('complete','needs_info')`),
    check(
      'tenants_individual_required',
      sql`${t.kind} = 'company' or (${t.fullName} is not null and (${t.profileStatus} = 'needs_info' or ${t.phone} is not null))`,
    ),
    check(
      'tenants_company_required',
      sql`${t.kind} <> 'company' or ${t.profileStatus} = 'needs_info' or (${t.companyName} is not null and ${t.taxCode} is not null)`,
    ),
    check(
      'tenants_foreign_required',
      sql`${t.kind} <> 'foreign' or ${t.profileStatus} = 'needs_info' or ${t.passportNumber} is not null`,
    ),
    check(
      'tenants_vietnamese_required',
      sql`${t.kind} <> 'vietnamese' or ${t.profileStatus} = 'needs_info' or ${t.idNumber} is not null`,
    ),
    index('tenants_phone_idx').on(t.phone),
    uniqueIndex('tenants_passport_unique')
      .on(t.passportNumber)
      .where(sql`${t.kind} = 'foreign'`),
    uniqueIndex('tenants_id_number_unique')
      .on(t.idNumber)
      .where(sql`${t.kind} = 'vietnamese'`),
    uniqueIndex('tenants_tax_code_unique')
      .on(t.taxCode)
      .where(sql`${t.kind} = 'company'`),
  ],
).enableRLS()

/** Bản đồ nguồn–đích khi nối dòng cũ về hồ sơ khách chung; khoá duy nhất làm việc chạy lại an toàn. */
export const customerLinkMap = pgTable(
  'customer_link_map',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceTable: text('source_table').$type<'short_term_guests'>().notNull(),
    sourceId: uuid('source_id').notNull(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    method: text('method').$type<'strong_id' | 'new_profile' | 'manual' | 'existing_link'>().notNull(),
    batchId: uuid('batch_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('customer_link_map_source_unique').on(t.sourceTable, t.sourceId),
    index('customer_link_map_tenant_idx').on(t.tenantId),
  ],
).enableRLS()

/** Hàng chờ đối chiếu: người có thẩm quyền quyết gộp hay giữ riêng. */
export const customerReviewItems = pgTable(
  'customer_review_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Lý do vào hàng chờ. `out_of_scope`: khớp hồ sơ ngoài phạm vi người nhập; `duplicate_in_stay`: hai dòng một người trong một lượt; `map_mismatch`: lệch bản đồ nối. */
    kind: text('kind')
      .$type<
        'possible_duplicate' | 'id_conflict' | 'missing_info' | 'out_of_scope' | 'duplicate_in_stay' | 'map_mismatch'
      >()
      .notNull(),
    /** Nguồn của mục chờ (khi bắt đầu từ một dòng người ở, chưa có hồ sơ thứ hai). Không có khoá ngoại để tránh vòng phụ thuộc giữa các schema. */
    sourceTable: text('source_table').$type<'short_term_guests'>(),
    sourceId: uuid('source_id'),
    stayId: uuid('stay_id'),
    tenantAId: uuid('tenant_a_id').references(() => tenants.id, { onDelete: 'restrict' }),
    tenantBId: uuid('tenant_b_id').references(() => tenants.id, { onDelete: 'restrict' }),
    evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').$type<'open' | 'resolved'>().notNull().default('open'),
    decision: text('decision').$type<
      'merged' | 'kept_separate' | 'same_person' | 'two_people' | 'linked' | 'rejected' | 'completed'
    >(),
    decidedBy: uuid('decided_by').references(() => userProfiles.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('customer_review_items_status_check', sql`${t.status} in ('open','resolved')`),
    check('customer_review_items_subject_check', sql`${t.tenantAId} is not null or ${t.sourceId} is not null`),
    uniqueIndex('customer_review_items_open_pair_unique')
      .on(t.kind, t.tenantAId, sql`coalesce(${t.tenantBId}, ${t.tenantAId})`)
      .where(sql`${t.status} = 'open' and ${t.sourceId} is null`),
    uniqueIndex('customer_review_items_open_source_unique')
      .on(t.kind, t.sourceTable, t.sourceId)
      .where(sql`${t.status} = 'open' and ${t.sourceId} is not null`),
    index('customer_review_items_source_idx').on(t.sourceTable, t.sourceId),
    index('customer_review_items_status_idx').on(t.status),
  ],
).enableRLS()

/** Mỗi lần gộp hồ sơ, đủ để hoàn tác. */
export const customerMerges = pgTable('customer_merges', {
  id: uuid('id').primaryKey().defaultRandom(),
  fromTenantId: uuid('from_tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'restrict' }),
  toTenantId: uuid('to_tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'restrict' }),
  moved: jsonb('moved')
    .$type<{
      shortTermGuestIds: string[]
      housekeepingTaskIds?: string[]
      guestCreditIds?: string[]
      filled?: Record<string, unknown>
    }>()
    .notNull(),
  mergedBy: uuid('merged_by').references(() => userProfiles.id, { onDelete: 'set null' }),
  mergedAt: timestamp('merged_at', { withTimezone: true }).notNull().defaultNow(),
  revertedAt: timestamp('reverted_at', { withTimezone: true }),
}).enableRLS()
