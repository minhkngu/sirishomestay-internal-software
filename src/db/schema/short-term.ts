import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { facilities, rooms } from './facilities'
import { userProfiles } from './users'
import { hrEmployees, hrPayrollDisbursements } from './hr'
import { tenants } from './tenants'

export const shortTermStays = pgTable(
  'short_term_stays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facilityId: uuid('facility_id').references(() => facilities.id),
    roomId: uuid('room_id').references(() => rooms.id),
    checkInDate: date('check_in_date', { mode: 'string' }),
    checkOutDate: date('check_out_date', { mode: 'string' }),
    status: text('status').$type<'checked_in' | 'checked_out' | 'cancelled'>().notNull().default('checked_in'),
    contactChannel: text('contact_channel')
      .$type<'zalo' | 'whatsapp' | 'kakaotalk' | 'line' | 'telegram' | 'messenger' | 'ota' | 'other'>()
      .notNull()
      .default('zalo'),
    contactHandle: text('contact_handle').notNull().default(''),
    note: text('note').notNull().default(''),
    checkedOutAt: timestamp('checked_out_at', { withTimezone: true }),
    createdBy: uuid('created_by').notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'short_term_stays_dates',
      sql`${t.checkInDate} is null or ${t.checkOutDate} is null or ${t.checkOutDate} > ${t.checkInDate}`,
    ),
    index('short_term_stays_facility_status_idx').on(t.facilityId, t.status),
    index('short_term_stays_room_status_idx').on(t.roomId, t.status),
  ],
).enableRLS()

export const shortTermGuests = pgTable(
  'short_term_guests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    stayId: uuid('stay_id')
      .notNull()
      .references(() => shortTermStays.id, { onDelete: 'cascade' }),
    isPrimary: boolean('is_primary').notNull().default(false),
    /** Hồ sơ khách dùng chung; null với dòng cũ chưa nối. Các cột nhận diện bên dưới là ảnh chụp lúc ở. */
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'restrict' }),
    /**
     * `normal`: có mã khách thì đã nối, chưa có thì chưa chuyển. `pending`: chờ đối chiếu, chưa gắn mã khách.
     * `duplicate_confirmed`: người đối chiếu xác nhận là cùng người với dòng chính cùng lượt; dòng giữ ID, ảnh, giá trị gốc.
     */
    linkState: text('link_state').$type<'normal' | 'pending' | 'duplicate_confirmed'>().notNull().default('normal'),
    duplicateOfGuestId: uuid('duplicate_of_guest_id').$type<string | null>(),
    fullName: text('full_name').notNull(),
    nationality: text('nationality').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    idType: text('id_type').$type<'passport' | 'cccd'>().notNull().default('passport'),
    idNumber: text('id_number').notNull().default(''),
    isVisaFree: boolean('is_visa_free').notNull().default(false),
    visaExpiry: date('visa_expiry', { mode: 'string' }),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('short_term_guests_stay_idx').on(t.stayId),
    index('short_term_guests_tenant_idx').on(t.tenantId),
    uniqueIndex('short_term_guests_stay_tenant_unique')
      .on(t.stayId, t.tenantId)
      .where(sql`${t.tenantId} is not null`),
    uniqueIndex('short_term_guests_stay_id_unique').on(t.stayId, t.id),
    index('short_term_guests_duplicate_of_idx').on(t.duplicateOfGuestId),
    // Dòng trùng chỉ trỏ được dòng cùng lượt (khoá ngoại ghép), không tự trỏ chính nó.
    foreignKey({
      name: 'short_term_guests_duplicate_of_fk',
      columns: [t.stayId, t.duplicateOfGuestId],
      foreignColumns: [t.stayId, t.id],
    }).onDelete('restrict'),
    check('short_term_guests_link_state_check', sql`${t.linkState} in ('normal','pending','duplicate_confirmed')`),
    check('short_term_guests_duplicate_not_self', sql`${t.duplicateOfGuestId} is distinct from ${t.id}`),
    check(
      'short_term_guests_duplicate_state_check',
      sql`(${t.linkState} = 'duplicate_confirmed') = (${t.duplicateOfGuestId} is not null)`,
    ),
    check('short_term_guests_unlinked_states_check', sql`${t.linkState} = 'normal' or ${t.tenantId} is null`),
  ],
).enableRLS()

/** Lịch dọn định kỳ của một phòng: sinh buổi vào housekeeping_tasks cho đến khi gỡ (isActive = false). */
export const housekeepingSchedules = pgTable(
  'housekeeping_schedules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facilityId: uuid('facility_id')
      .notNull()
      .references(() => facilities.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'weekly' | 'dates'>().notNull(),
    /** Kiểu weekly: 1 = Thứ Hai … 7 = Chủ nhật. */
    weekdays: integer('weekdays').array().notNull().default([]),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    /** Đã sinh buổi đến ngày này; buổi đã xoá trong khoảng đó không sinh lại. */
    generatedUntil: date('generated_until', { mode: 'string' }),
    assignedTo: uuid('assigned_to').references(() => userProfiles.id, { onDelete: 'set null' }),
    note: text('note').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('housekeeping_schedules_facility_idx').on(t.facilityId, t.isActive)],
).enableRLS()

export const housekeepingTasks = pgTable(
  'housekeeping_tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facilityId: uuid('facility_id')
      .notNull()
      .references(() => facilities.id),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id),
    stayId: uuid('stay_id').references(() => shortTermStays.id, { onDelete: 'set null' }),
    /** Khách được dọn cho: nối thẳng hồ sơ khách; `stayId` chỉ còn ở dữ liệu danh bạ cũ. */
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    scheduledDate: date('scheduled_date', { mode: 'string' }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    source: text('source').$type<'auto' | 'manual' | 'recurring'>().notNull().default('auto'),
    scheduleId: uuid('schedule_id').references(() => housekeepingSchedules.id, { onDelete: 'set null' }),
    /** Ngày gốc theo lịch; khác scheduledDate nghĩa là buổi đã dời. */
    plannedDate: date('planned_date', { mode: 'string' }),
    status: text('status').$type<'pending' | 'done' | 'declined'>().notNull().default('pending'),
    assignedTo: uuid('assigned_to').references(() => userProfiles.id, { onDelete: 'set null' }),
    completedBy: uuid('completed_by'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    guestNotifiedAt: timestamp('guest_notified_at', { withTimezone: true }),
    guestNotifiedBy: uuid('guest_notified_by'),
    note: text('note').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('housekeeping_tasks_facility_date_idx').on(t.facilityId, t.scheduledDate),
    index('housekeeping_tasks_stay_date_idx').on(t.stayId, t.scheduledDate),
    index('housekeeping_tasks_tenant_idx').on(t.tenantId),
    uniqueIndex('housekeeping_tasks_schedule_planned_idx').on(t.scheduleId, t.plannedDate),
  ],
).enableRLS()

export const shortTermCashCategories = pgTable(
  'short_term_cash_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    direction: text('direction').$type<'in' | 'out'>().notNull(),
    name: text('name').notNull(),
    /** Nội dung chi gắn với việc khác: 'incident' = sửa chữa (chọn sự cố), 'purchase' = mua sắm (chọn món hàng). */
    linkType: text('link_type').$type<'incident' | 'purchase'>(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('short_term_cash_categories_direction_check', sql`${t.direction} in ('in','out')`),
    index('short_term_cash_categories_dir_sort_idx').on(t.direction, t.sortOrder),
  ],
).enableRLS()

export const shortTermCashTransactions = pgTable(
  'short_term_cash_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').$type<'cash_in' | 'cash_out' | 'staff_advance' | 'fund_topup' | 'fund_withdraw'>().notNull(),
    amount: integer('amount').notNull(),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    facilityId: uuid('facility_id').references(() => facilities.id, { onDelete: 'restrict' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    stayId: uuid('stay_id').references(() => shortTermStays.id, { onDelete: 'set null' }),
    categoryId: uuid('category_id').references(() => shortTermCashCategories.id, { onDelete: 'restrict' }),
    note: text('note').notNull().default(''),
    /** Khoản chi mua hàng: id tài sản cũ hoặc id lô mua hàng (không khoá ngoại vì short-term không phụ thuộc tầng trên). */
    assetId: uuid('asset_id'),
    purchaseId: uuid('purchase_id'),
    /** Chi sửa chữa: id sự cố (không khoá ngoại vì short-term không phụ thuộc leasing cùng tầng). */
    incidentId: uuid('incident_id'),
    purchaseKind: text('purchase_kind').$type<'deposit' | 'payment'>(),
    advancedByUserId: uuid('advanced_by_user_id').references(() => userProfiles.id, { onDelete: 'set null' }),
    /** Người ứng chưa có tài khoản: gắn thẳng hồ sơ nhân viên. */
    advancedByEmployeeId: uuid('advanced_by_employee_id').references(() => hrEmployees.id, { onDelete: 'restrict' }),
    payrollDisbursementId: uuid('payroll_disbursement_id').references(() => hrPayrollDisbursements.id, {
      onDelete: 'restrict',
    }),
    reimbursedAt: timestamp('reimbursed_at', { withTimezone: true }),
    reimbursedOn: date('reimbursed_on', { mode: 'string' }),
    reimbursedBy: uuid('reimbursed_by').references(() => userProfiles.id, { onDelete: 'set null' }),
    reimbursementMethod: text('reimbursement_method').$type<'external' | 'cash_fund'>(),
    reimbursementNote: text('reimbursement_note').notNull().default(''),
    fundStatus: text('fund_status').$type<'in_fund' | 'in_box'>().notNull().default('in_fund'),
    collectedAt: timestamp('collected_at', { withTimezone: true }),
    collectedOn: date('collected_on', { mode: 'string' }),
    collectedBy: uuid('collected_by').references(() => userProfiles.id, { onDelete: 'set null' }),
    changeDueAmount: integer('change_due_amount').notNull().default(0),
    changeReturnedAt: timestamp('change_returned_at', { withTimezone: true }),
    changeReturnedOn: date('change_returned_on', { mode: 'string' }),
    changeReturnedBy: uuid('change_returned_by').references(() => userProfiles.id, { onDelete: 'set null' }),
    changeReturnMethod: text('change_return_method').$type<
      'cash_fund' | 'staff_advance' | 'from_box' | 'guest_credit'
    >(),
    changeReturnStaffId: uuid('change_return_staff_id').references(() => userProfiles.id, { onDelete: 'set null' }),
    changeReturnStaffEmployeeId: uuid('change_return_staff_employee_id').references(() => hrEmployees.id, {
      onDelete: 'restrict',
    }),
    changeReturnAdvanceTxId: uuid('change_return_advance_tx_id'),
    changeReturnCreditId: uuid('change_return_credit_id'),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('short_term_cash_transactions_amount_check', sql`${t.amount} > 0`),
    check(
      'short_term_cash_tx_purchase_check',
      sql`((${t.purchaseId} is not null or ${t.assetId} is not null) = (${t.purchaseKind} is not null)) and (${t.purchaseKind} is null or ${t.kind} in ('cash_out','staff_advance'))`,
    ),
    check(
      'short_term_cash_transactions_kind_check',
      sql`${t.kind} in ('cash_in','cash_out','staff_advance','fund_topup','fund_withdraw')`,
    ),
    check(
      'short_term_cash_transactions_reimburse_method_check',
      sql`${t.reimbursementMethod} is null or ${t.reimbursementMethod} in ('external','cash_fund')`,
    ),
    check('short_term_cash_tx_fund_status_check', sql`${t.fundStatus} in ('in_fund','in_box')`),
    check('short_term_cash_tx_change_due_check', sql`${t.changeDueAmount} >= 0 and ${t.changeDueAmount} < ${t.amount}`),
    check(
      'short_term_cash_tx_change_method_check',
      sql`${t.changeReturnMethod} is null or ${t.changeReturnMethod} in ('cash_fund','staff_advance','from_box','guest_credit')`,
    ),
    index('short_term_cash_tx_occurred_idx').on(t.occurredOn),
    index('short_term_cash_tx_asset_idx').on(t.assetId),
    index('short_term_cash_tx_purchase_idx').on(t.purchaseId),
    index('short_term_cash_tx_facility_occurred_idx').on(t.facilityId, t.occurredOn),
    index('short_term_cash_tx_kind_reimbursed_idx').on(t.kind, t.reimbursedAt),
    index('short_term_cash_tx_payroll_disbursement_idx').on(t.payrollDisbursementId),
  ],
).enableRLS()

export const shortTermGuestCredits = pgTable(
  'short_term_guest_credits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facilityId: uuid('facility_id').references(() => facilities.id, { onDelete: 'restrict' }),
    stayId: uuid('stay_id').references(() => shortTermStays.id, { onDelete: 'set null' }),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    guestName: text('guest_name').notNull(),
    guestContact: text('guest_contact').notNull().default(''),
    source: text('source').$type<'bank_transfer' | 'cash_change'>().notNull().default('bank_transfer'),
    sourceTransactionId: uuid('source_transaction_id').references(() => shortTermCashTransactions.id, {
      onDelete: 'set null',
    }),
    originalAmount: integer('original_amount').notNull(),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    note: text('note').notNull().default(''),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('short_term_guest_credits_amount_check', sql`${t.originalAmount} > 0`),
    check('short_term_guest_credits_source_check', sql`${t.source} in ('bank_transfer','cash_change')`),
    index('short_term_guest_credits_facility_occurred_idx').on(t.facilityId, t.occurredOn),
    index('short_term_guest_credits_tenant_idx').on(t.tenantId),
  ],
).enableRLS()

export const shortTermGuestCreditUsages = pgTable(
  'short_term_guest_credit_usages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    creditId: uuid('credit_id')
      .notNull()
      .references(() => shortTermGuestCredits.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'apply' | 'refund_transfer' | 'refund_cash'>().notNull(),
    amount: integer('amount').notNull(),
    usedOn: date('used_on', { mode: 'string' }).notNull(),
    stayId: uuid('stay_id').references(() => shortTermStays.id, { onDelete: 'set null' }),
    cashTransactionId: uuid('cash_transaction_id').references(() => shortTermCashTransactions.id, {
      onDelete: 'set null',
    }),
    note: text('note').notNull().default(''),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('short_term_guest_credit_usages_amount_check', sql`${t.amount} > 0`),
    check('short_term_guest_credit_usages_kind_check', sql`${t.kind} in ('apply','refund_transfer','refund_cash')`),
    index('short_term_guest_credit_usages_credit_idx').on(t.creditId),
  ],
).enableRLS()
