import { ADVANCE_STATUSES } from '../../domain/advance-status'
import { z } from 'zod'
import { MAX_MONEY } from '@/domain/money'
const amount = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/)
  .refine((value) => Number(value) <= MAX_MONEY, 'Số tiền vượt giới hạn')
export const ruleSchema = z
  .object({
    id: z.string().uuid().optional(),
    note: z.string().trim().max(2000).default(''),
    name: z.string().trim().min(1),
    penaltyType: z.enum(['level', 'actual']).default('level'),
    amount: amount.optional(),
    unit: z.string().trim().min(1, 'Cần nhập đơn vị tính').max(30).default('lần'),
    active: z.boolean().default(true),
  })
  .refine((rule) => rule.penaltyType === 'actual' || rule.amount !== undefined, {
    message: 'Cần nhập mức tiền',
    path: ['amount'],
  })
  .transform((rule) => ({ ...rule, amount: rule.penaltyType === 'actual' ? '0' : rule.amount! }))
export const violationSchema = z.object({
  employeeId: z.string().uuid(),
  day: z.iso.date(),
  ruleId: z.string().uuid(),
  /** Số khách, số lần vi phạm; chỉ nhân với quy chuẩn theo mức. */
  quantity: z.number().int().min(1, 'Số lượng từ 1 trở lên').max(1000, 'Số lượng tối đa 1.000').default(1),
  /** Chỉ dùng cho quy chuẩn theo thực tế. */
  amount: amount.refine((value) => Number(value) > 0, 'Số tiền phạt phải lớn hơn 0').optional(),
  note: z.string().trim().max(2000).default(''),
})
/** Điều chỉnh lương: số dương là cộng, số âm là trừ. */
export const allowanceSchema = z.object({
  employeeId: z.string().uuid(),
  day: z.iso.date(),
  amount: z
    .string()
    .regex(/^-?\d+(\.\d{1,2})?$/)
    .refine((value) => Number(value) !== 0, 'Số tiền điều chỉnh phải khác 0')
    .refine((value) => Math.abs(Number(value)) <= MAX_MONEY, 'Số tiền vượt giới hạn'),
  description: z.string().trim().min(1, 'Cần nhập lý do'),
})
/** Thưởng ghi tay: luôn là số dương, phải có lý do. */
export const bonusSchema = z.object({
  employeeId: z.string().uuid(),
  day: z.iso.date(),
  amount: amount.refine((value) => Number(value) > 0, 'Số tiền thưởng phải lớn hơn 0'),
  description: z.string().trim().min(1, 'Cần nhập lý do'),
})
export const advanceSchema = z.object({
  employeeId: z.string().uuid(),
  paidOn: z.iso.date(),
  amount: amount.refine((s) => /^\d+$/.test(s) && Number(s) > 0, 'Khoản ứng phải là số đồng nguyên dương'),
  /** Trống khi chưa chi: hình thức chọn lúc bấm chi; cột vẫn giữ mặc định của DB và không hiện khi chờ chi. */
  method: z
    .enum(['cash', 'transfer', ''])
    .default('')
    .transform((value) => value || undefined),
  reason: z.string().trim().max(500, 'Tối đa 500 ký tự').default(''),
  /** Báo Telegram cho người chi (lập từ Đề nghị chi). */
  notify: z.boolean().default(false),
})
export const advanceUpdateSchema = advanceSchema.extend({ id: z.string().uuid() })
/** Nhân viên gửi yêu cầu ứng: số tiền, ngày cần, hình thức nhận và lý do. */
export const advanceRequestSchema = z.object({
  amount: advanceSchema.shape.amount,
  method: z.enum(['cash', 'transfer']).default('cash'),
  paidOn: z.iso.date('Chọn ngày cần'),
  reason: z.string().trim().min(1, 'Nhập lý do ứng').max(500, 'Tối đa 500 ký tự'),
})
export const advanceRejectSchema = z.object({
  id: z.uuid(),
  reason: z.string().trim().min(1, 'Nhập lý do từ chối').max(500, 'Tối đa 500 ký tự'),
})
export const advanceStatusSchema = z.object({ id: z.string().uuid(), status: z.enum(ADVANCE_STATUSES) })
export const violationUpdateSchema = violationSchema.extend({ id: z.string().uuid() })
export const bonusUpdateSchema = bonusSchema.extend({ id: z.string().uuid() })
export const allowanceUpdateSchema = allowanceSchema.extend({ id: z.string().uuid() })
