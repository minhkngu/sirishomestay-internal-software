import { z } from 'zod'
import { MAX_MONEY } from '@/domain/money'
const amount = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/)
  .refine((value) => Number(value) <= MAX_MONEY, 'Số tiền vượt giới hạn')
export const ruleSchema = z.object({
  id: z.string().uuid().optional(),
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  amount,
  active: z.boolean().default(true),
})
export const violationSchema = z.object({
  employeeId: z.string().uuid(),
  day: z.iso.date(),
  ruleId: z.string().uuid(),
  attendanceId: z.string().uuid().nullable().default(null),
  note: z.string().trim().max(2000).default(''),
})
export const allowanceSchema = z.object({
  employeeId: z.string().uuid(),
  day: z.iso.date(),
  amount,
  description: z.string().trim().min(1),
})
export const advanceSchema = z.object({
  employeeId: z.string().uuid(),
  paidOn: z.iso.date(),
  amount: amount.refine((s) => /^\d+$/.test(s) && Number(s) > 0, 'Khoản ứng phải là số đồng nguyên dương'),
  startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
})
