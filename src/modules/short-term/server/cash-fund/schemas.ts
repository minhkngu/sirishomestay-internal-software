import { z } from 'zod'
import { parseFlexibleDate } from '@/domain/dates'
import { MAX_MONEY } from '@/domain/money'
import {
  CASH_CATEGORY_DIRECTIONS,
  CASH_FUND_STATUSES,
  CASH_TRANSACTION_KINDS,
  CHANGE_RETURN_METHODS,
  GUEST_CREDIT_SOURCES,
  GUEST_CREDIT_USAGE_KINDS,
  REIMBURSEMENT_METHODS,
} from '../../domain/constants'

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
  .refine((v) => parseFlexibleDate(v) === v, 'Ngày không tồn tại')

const positiveMoney = z
  .number({ message: 'Nhập số tiền hợp lệ' })
  .int('Số tiền phải là số nguyên')
  .min(1, 'Số tiền phải lớn hơn 0')
  .max(MAX_MONEY, 'Số tiền vượt quá giới hạn')

export const createCashCategorySchema = z.object({
  direction: z.enum(CASH_CATEGORY_DIRECTIONS),
  name: z.string().trim().min(1, 'Nhập tên nội dung').max(120, 'Tên nội dung tối đa 120 ký tự'),
  sortOrder: z.number().int().min(0).max(9999).default(0),
})

export const updateCashCategorySchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên nội dung').max(120, 'Tên nội dung tối đa 120 ký tự').optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
})

export const createCashTransactionSchema = z.object({
  kind: z.enum(CASH_TRANSACTION_KINDS),
  amount: positiveMoney,
  occurredOn: isoDate,
  facilityId: z.string().uuid('Cơ sở không hợp lệ').nullable().optional(),
  roomId: z.string().uuid('Phòng không hợp lệ').nullable().optional(),
  stayId: z.string().uuid('Khách không hợp lệ').nullable().optional(),
  categoryId: z.string().uuid('Nội dung không hợp lệ').nullable().optional(),
  incidentId: z.string().uuid('Sự cố không hợp lệ').nullable().optional(),
  note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').default(''),
  advancedByUserId: z.string().uuid('Nhân viên ứng không hợp lệ').nullable().optional(),
  advancedByEmployeeId: z.string().uuid('Nhân viên ứng không hợp lệ').nullable().optional(),
  fundStatus: z.enum(CASH_FUND_STATUSES).default('in_fund'),
  changeDueAmount: z.number().int('Tiền thối phải là số nguyên').min(0, 'Tiền thối không âm').max(MAX_MONEY).default(0),
})

export const updateCashTransactionSchema = createCashTransactionSchema

export const reimburseStaffAdvanceSchema = z.object({
  reimbursedOn: isoDate.optional(),
  reimbursementMethod: z.enum(REIMBURSEMENT_METHODS).default('external'),
  reimbursementNote: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').default(''),
})

export const reimburseStaffAdvancesSchema = reimburseStaffAdvanceSchema.extend({
  ids: z.array(z.string().uuid()).min(1, 'Chọn ít nhất một khoản ứng').max(200, 'Mỗi lượt hoàn tối đa 200 khoản'),
})

export const collectBoxCashSchema = z.object({
  collectedOn: isoDate.optional(),
  deductChangeFromBox: z.boolean().default(false),
})

export const returnCashChangeSchema = z.object({
  method: z.enum(CHANGE_RETURN_METHODS),
  returnedOn: isoDate.optional(),
  staffUserId: z.string().uuid('Nhân viên thối tiền không hợp lệ').nullable().optional(),
  staffEmployeeId: z.string().uuid('Nhân viên thối tiền không hợp lệ').nullable().optional(),
  guestName: z.string().trim().max(120, 'Tên khách tối đa 120 ký tự').optional(),
  guestContact: z.string().trim().max(120, 'Liên hệ tối đa 120 ký tự').optional(),
  tenantId: z.string().uuid('Khách không hợp lệ').nullable().optional(),
})

export const createGuestCreditSchema = z.object({
  facilityId: z.string().uuid('Cơ sở không hợp lệ').nullable().optional().default(null),
  stayId: z.string().uuid('Khách không hợp lệ').nullable().optional(),
  tenantId: z.string().uuid('Khách không hợp lệ').nullable().optional(),
  guestName: z.string().trim().min(1, 'Nhập tên khách').max(120, 'Tên khách tối đa 120 ký tự'),
  guestContact: z.string().trim().max(120, 'Liên hệ tối đa 120 ký tự').default(''),
  source: z.enum(GUEST_CREDIT_SOURCES).default('bank_transfer'),
  originalAmount: positiveMoney,
  occurredOn: isoDate,
  note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').default(''),
})

export const updateGuestCreditSchema = createGuestCreditSchema.pick({
  guestName: true,
  guestContact: true,
  originalAmount: true,
  occurredOn: true,
  note: true,
})

export const applyGuestCreditSchema = z.object({
  kind: z.enum(GUEST_CREDIT_USAGE_KINDS),
  amount: positiveMoney,
  usedOn: isoDate,
  stayId: z.string().uuid('Khách không hợp lệ').nullable().optional(),
  note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').default(''),
})
