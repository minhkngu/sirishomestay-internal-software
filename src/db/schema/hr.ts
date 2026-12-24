import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { userProfiles } from './users'

export const hrEmployees = pgTable(
  'hr_employees',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fullName: text('full_name').notNull(),
    group: text('group').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date'),
    bankName: text('bank_name').notNull().default(''),
    bankAccount: text('bank_account').notNull().default(''),
    bankAccountName: text('bank_account_name').notNull().default(''),
    userProfileId: uuid('user_profile_id')
      .unique()
      .references(() => userProfiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('hr_employees_group_check', sql`${t.group} in ('housekeeping','customer_service')`),
    check('hr_employees_dates_check', sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`),
  ],
).enableRLS()

/** Mẫu ca dùng để điền sẵn giờ và xác định đơn giá theo nhân viên. */
export const hrShiftTemplates = pgTable(
  'hr_shift_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('hr_shift_template_start_check', sql`${t.startTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check('hr_shift_template_end_check', sql`${t.endTime} ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'`),
  ],
).enableRLS()

export const hrShifts = pgTable(
  'hr_shifts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => hrEmployees.id),
    templateId: uuid('template_id').references(() => hrShiftTemplates.id),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    note: text('note').notNull().default(''),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('hr_shifts_time_check', sql`${t.endsAt} > ${t.startsAt}`),
    index('hr_shifts_employee_start_active_idx')
      .on(t.employeeId, t.startsAt)
      .where(sql`${t.deletedAt} is null`),
  ],
).enableRLS()

/** Lịch chuẩn theo thứ: 0 là Chủ nhật, giờ có dạng HH:mm. */
export type WeeklySchedule = Record<
  string,
  { start: string; end: string; breakMinutes: number; breakStart?: string } | null
>
export const hrEmploymentTerms = pgTable(
  'hr_employment_terms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => hrEmployees.id),
    effectiveDate: date('effective_date').notNull(),
    hourlyRate: numeric('hourly_rate', { precision: 16, scale: 2 }),
    shiftHourlyRates: jsonb('shift_hourly_rates').$type<Record<string, string>>().notNull().default({}),
    monthlySalary: numeric('monthly_salary', { precision: 16, scale: 2 }),
    overtimeRate: numeric('overtime_rate', { precision: 16, scale: 2 }),
    fixedAllowance: numeric('fixed_allowance', { precision: 16, scale: 2 }),
    fixedAllowances: jsonb('fixed_allowances').$type<{ name: string; amount: string }[]>().notNull().default([]),
    socialInsurance: numeric('social_insurance', { precision: 16, scale: 2 }),
    insuranceSalary: numeric('insurance_salary', { precision: 16, scale: 2 }),
    /** Tỷ lệ BHXH người lao động đóng trên lương căn cứ (%). */
    socialInsuranceRate: numeric('social_insurance_rate', { precision: 5, scale: 2 }).notNull().default('8'),
    /** Diễn giải phụ cấp cố định (xăng xe, ăn trưa…). */
    allowanceNote: text('allowance_note').notNull().default(''),
    weeklySchedule: jsonb('weekly_schedule').$type<WeeklySchedule>(),
    /** Buồng phòng: số ngày được nghỉ mỗi tháng. Trống là mức cũ tính theo thứ nghỉ trong lịch tuần. */
    monthlyDaysOff: integer('monthly_days_off'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('hr_terms_employee_effective_unique').on(t.employeeId, t.effectiveDate),
    check('hr_terms_insurance_rate_check', sql`${t.socialInsuranceRate} between 0 and 100`),
    check('hr_terms_days_off_check', sql`${t.monthlyDaysOff} is null or ${t.monthlyDaysOff} between 0 and 27`),
  ],
).enableRLS()

export const hrHolidays = pgTable(
  'hr_holidays',
  {
    day: date('day').primaryKey(),
    name: text('name').notNull(),
    multiplier: numeric('multiplier', { precision: 10, scale: 4 }).notNull(),
  },
  (t) => [check('hr_holidays_multiplier_check', sql`${t.multiplier} > 0`)],
).enableRLS()

export type TimeInterval = { start: string; end: string }
/** Vị trí lúc bấm Vào ca, Ra ca; trống với bản ghi nhập tay. */
export type CheckinPlace = {
  lat: number
  lng: number
  accuracy: number
  facilityId: string
  locationName?: string
  distanceM: number
}
export const hrAttendance = pgTable(
  'hr_attendance',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => hrEmployees.id),
    shiftId: uuid('shift_id').references(() => hrShifts.id),
    day: date('day').notNull(),
    kind: text('kind').notNull(),
    /** Nghỉ không báo trước: buồng phòng tính 2 ngày nghỉ, CSKH phạt 2 ngày lương. */
    noNotice: boolean('no_notice').notNull().default(false),
    paidMinutes: integer('paid_minutes'),
    plannedStart: timestamp('planned_start', { withTimezone: true }),
    plannedEnd: timestamp('planned_end', { withTimezone: true }),
    actualStart: timestamp('actual_start', { withTimezone: true }),
    actualEnd: timestamp('actual_end', { withTimezone: true }),
    plannedBreaks: jsonb('planned_breaks').$type<TimeInterval[]>().notNull().default([]),
    unpaidBreaks: jsonb('unpaid_breaks').$type<TimeInterval[]>().notNull().default([]),
    note: text('note').notNull().default(''),
    source: text('source').notNull().default('manual'),
    checkinPlace: jsonb('checkin_place').$type<CheckinPlace | null>(),
    checkoutPlace: jsonb('checkout_place').$type<CheckinPlace | null>(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => userProfiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('hr_attendance_employee_day_idx').on(t.employeeId, t.day),
    uniqueIndex('hr_attendance_shift_unique')
      .on(t.shiftId)
      .where(sql`${t.shiftId} is not null`),
    check(
      'hr_attendance_kind_check',
      sql`${t.kind} in ('shift','unpaid_leave','paid_leave','overtime','holiday_work','variance')`,
    ),
    check('hr_attendance_notice_check', sql`not ${t.noNotice} or ${t.kind} = 'unpaid_leave'`),
    check(
      'hr_attendance_actual_check',
      sql`${t.actualStart} is null or ${t.actualEnd} is null or ${t.actualEnd} > ${t.actualStart}`,
    ),
  ],
).enableRLS()

/** Nhân viên xin sửa hoặc bổ sung chấm công; duyệt xong mới ghi vào bảng công. */
export const hrAttendanceRequests = pgTable(
  'hr_attendance_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => hrEmployees.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => userProfiles.id),
    /** `wrong`: bản ghi sai giờ hoặc sai ngày; `missing`: chưa có bản ghi. */
    kind: text('kind').$type<'wrong' | 'missing'>().notNull(),
    /** Ngày đang ghi sai; thiếu chấm công thì bằng ngày đúng. */
    wrongDay: date('wrong_day').notNull(),
    attendanceId: uuid('attendance_id'),
    /** Giờ đang ghi lúc gửi yêu cầu, để người duyệt so. */
    oldStart: timestamp('old_start', { withTimezone: true }),
    oldEnd: timestamp('old_end', { withTimezone: true }),
    day: date('day').notNull(),
    /** Ca đã xếp của ngày đúng; không có thì dùng mẫu ca. */
    shiftId: uuid('shift_id'),
    templateId: uuid('template_id'),
    shiftLabel: text('shift_label').notNull().default(''),
    /** Giờ đề nghị; bỏ trống mốc nào là giữ nguyên mốc đó. Phải có ít nhất một mốc. */
    actualStart: timestamp('actual_start', { withTimezone: true }),
    actualEnd: timestamp('actual_end', { withTimezone: true }),
    reason: text('reason').notNull(),
    /** `draft`: đang tải ảnh, chưa gửi duyệt. */
    status: text('status').$type<'draft' | 'pending' | 'approved' | 'rejected'>().notNull().default('draft'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    rejectReason: text('reject_reason').notNull().default(''),
    telegramMessages: jsonb('telegram_messages').$type<{ chatId: string; messageId: number }[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('hr_attendance_requests_status_idx').on(t.status, t.createdAt),
    index('hr_attendance_requests_employee_idx').on(t.employeeId, t.day),
    check('hr_attendance_requests_kind_check', sql`${t.kind} in ('wrong','missing')`),
    check('hr_attendance_requests_status_check', sql`${t.status} in ('draft','pending','approved','rejected')`),
    check('hr_attendance_requests_time_check', sql`${t.actualEnd} > ${t.actualStart}`),
    check('hr_attendance_requests_time_present_check', sql`${t.actualStart} is not null or ${t.actualEnd} is not null`),
  ],
).enableRLS()

/** Tin bot hỏi lý do từ chối yêu cầu sửa chấm công. */
export const hrAttendanceRequestPrompts = pgTable(
  'hr_attendance_request_prompts',
  {
    chatId: text('chat_id').notNull(),
    messageId: integer('message_id').notNull(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => hrAttendanceRequests.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.chatId, t.messageId] })],
).enableRLS()

/** Một dòng điều phối chung: mọi thay đổi đầu vào và thao tác chốt lấy khóa này trước. */
export const hrPayrollCoordinator = pgTable(
  'hr_payroll_coordinator',
  {
    id: integer('id').primaryKey().default(1),
  },
  (t) => [check('hr_payroll_coordinator_singleton_check', sql`${t.id} = 1`)],
).enableRLS()
export const hrPayrollVersions = pgTable(
  'hr_payroll_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    month: text('month').notNull(),
    version: integer('version').notNull(),
    status: text('status').notNull(),
    snapshot: jsonb('snapshot').notNull(),
    finalizedBy: uuid('finalized_by')
      .notNull()
      .references(() => userProfiles.id),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }).notNull().defaultNow(),
    reopenedBy: uuid('reopened_by').references(() => userProfiles.id),
    reopenedAt: timestamp('reopened_at', { withTimezone: true }),
    reopenReason: text('reopen_reason'),
  },
  (t) => [
    uniqueIndex('hr_payroll_month_version_unique').on(t.month, t.version),
    uniqueIndex('hr_payroll_active_month_unique')
      .on(t.month)
      .where(sql`${t.status} = 'finalized'`),
    check('hr_payroll_status_check', sql`${t.status} in ('finalized','reopened')`),
  ],
).enableRLS()

export const hrViolationRules = pgTable(
  'hr_violation_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** level: phạt đúng `amount`; actual: nhập tiền khi ghi vi phạm, `amount` = 0. */
    penaltyType: text('penalty_type').notNull().default('level'),
    amount: numeric('amount', { precision: 16, scale: 2 }).notNull(),
    /** Đơn vị đếm khi phạt theo mức: lần, khách, phòng… */
    unit: text('unit').notNull().default('lần'),
    note: text('note').notNull().default(''),
    active: boolean('active').notNull().default(true),
  },
  (t) => [check('hr_violation_rules_penalty_type_check', sql`${t.penaltyType} in ('level','actual')`)],
).enableRLS()
export const hrAdjustments = pgTable(
  'hr_adjustments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => hrEmployees.id),
    day: date('day').notNull(),
    kind: text('kind').notNull(),
    amount: numeric('amount', { precision: 16, scale: 2 }).notNull(),
    description: text('description').notNull(),
    /** Ghi chú người ghi nhập cho vi phạm; `description` là câu đã ghép để hiển thị. */
    note: text('note').notNull().default(''),
    ruleId: uuid('rule_id').references(() => hrViolationRules.id),
    ruleAmountSnapshot: numeric('rule_amount_snapshot', { precision: 16, scale: 2 }),
    attendanceId: uuid('attendance_id').references(() => hrAttendance.id),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => userProfiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('hr_adjustments_employee_day_idx').on(t.employeeId, t.day),
    uniqueIndex('hr_adjustments_attendance_unique')
      .on(t.attendanceId)
      .where(sql`${t.attendanceId} is not null`),
    check('hr_adjustments_kind_check', sql`${t.kind} in ('allowance','violation','bonus')`),
    // Chỉ khoản điều chỉnh (`allowance`) được âm, nghĩa là trừ.
    check('hr_adjustments_amount_check', sql`${t.amount} >= 0 or ${t.kind} = 'allowance'`),
  ],
).enableRLS()
export const hrSalaryAdvances = pgTable(
  'hr_salary_advances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => hrEmployees.id),
    paidOn: date('paid_on').notNull(),
    amount: numeric('amount', { precision: 16, scale: 2 }).notNull(),
    startMonth: text('start_month').notNull(),
    /** Hình thức chi: cash, transfer. Ảnh biên nhận lưu ở bảng `files` (advance_receipt). */
    method: text('method').notNull().default('cash'),
    /**
     * Chờ duyệt (nhân viên gửi), chờ chi (đã duyệt hoặc nhân sự ghi trực tiếp), đã chi, bị từ chối, đã rút.
     * Khoản có trước khi thêm cột mặc định là đã chi. Chỉ chờ chi và đã chi được tính vào lương.
     */
    status: text('status').notNull().default('paid'),
    /** Lý do nhân viên gửi yêu cầu ứng. */
    reason: text('reason').notNull().default(''),
    decidedBy: uuid('decided_by').references(() => userProfiles.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    rejectReason: text('reject_reason').notNull().default(''),
    telegramMessages: jsonb('telegram_messages').$type<{ chatId: string; messageId: number }[]>().notNull().default([]),
    /** Thời điểm nhân sự bấm Đã chi; trống khi đang chờ chi. */
    disbursedAt: timestamp('disbursed_at', { withTimezone: true }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => userProfiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('hr_salary_advance_amount_check', sql`${t.amount} > 0`),
    check('hr_salary_advance_method_check', sql`${t.method} in ('cash','transfer')`),
    check('hr_salary_advance_status_check', sql`${t.status} in ('requested','pending','paid','rejected','cancelled')`),
    // Mỗi nhân viên chỉ một yêu cầu đang chờ duyệt, kể cả khi hai lần gửi đến cùng lúc.
    uniqueIndex('hr_salary_advance_one_requested_unique')
      .on(t.employeeId)
      .where(sql`${t.status} = 'requested'`),
  ],
).enableRLS()

/** Tin bot hỏi lý do từ chối yêu cầu ứng lương. */
export const hrSalaryAdvancePrompts = pgTable(
  'hr_salary_advance_prompts',
  {
    chatId: text('chat_id').notNull(),
    messageId: integer('message_id').notNull(),
    advanceId: uuid('advance_id')
      .notNull()
      .references(() => hrSalaryAdvances.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.chatId, t.messageId] })],
).enableRLS()
export const hrAdvanceRecoveries = pgTable(
  'hr_advance_recoveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id')
      .notNull()
      .references(() => hrPayrollVersions.id),
    advanceId: uuid('advance_id')
      .notNull()
      .references(() => hrSalaryAdvances.id),
    amount: numeric('amount', { precision: 16, scale: 2 }).notNull(),
  },
  (t) => [
    uniqueIndex('hr_recovery_version_advance_unique').on(t.versionId, t.advanceId),
    index('hr_recovery_advance_idx').on(t.advanceId),
  ],
).enableRLS()

/** Lương tại lần ghi chi đầu tiên và phân bổ ứng được giữ để đối soát về sau. */
export const hrPayrollDisbursements = pgTable(
  'hr_payroll_disbursements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => hrEmployees.id),
    month: text('month').notNull(),
    payrollAmount: numeric('payroll_amount', { precision: 16, scale: 2 }).notNull(),
    payrollSnapshot: jsonb('payroll_snapshot')
      .$type<{ kind: string; description: string; amount: number }[]>()
      .notNull()
      .default([]),
    paidAmount: numeric('paid_amount', { precision: 16, scale: 2 }).notNull().default('0'),
    retainedAmount: numeric('retained_amount', { precision: 16, scale: 2 }).notNull().default('0'),
    recoveries: jsonb('recoveries').$type<{ advanceId: string; amount: number }[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('hr_disbursement_employee_month_unique').on(t.employeeId, t.month),
    index('hr_disbursement_month_employee_idx').on(t.month, t.employeeId),
    check('hr_disbursement_month_check', sql`${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check('hr_disbursement_amount_check', sql`${t.paidAmount} >= 0 and ${t.retainedAmount} >= 0`),
  ],
).enableRLS()

export const hrPayrollDisbursementEvents = pgTable(
  'hr_payroll_disbursement_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    disbursementId: uuid('disbursement_id')
      .notNull()
      .references(() => hrPayrollDisbursements.id),
    paidAmount: numeric('paid_amount', { precision: 16, scale: 2 }).notNull(),
    retainedAmount: numeric('retained_amount', { precision: 16, scale: 2 }).notNull(),
    note: text('note').notNull().default(''),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => userProfiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('hr_disbursement_events_idx').on(t.disbursementId, t.createdAt)],
).enableRLS()
