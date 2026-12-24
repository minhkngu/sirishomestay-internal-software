import { z } from 'zod'

export const expenseInput = z.object({
  /** Trống (null) là khoản chi chung, không thuộc cơ sở nào. */
  facilityId: z.uuid().nullable().default(null),
  roomId: z.uuid().nullable().optional(),
  category: z.enum(['repair', 'utility', 'salary', 'other']),
  date: z.iso.date(),
  amount: z.number().int().positive().safe(),
  method: z.enum(['cash', 'transfer', 'other']),
  payee: z.string().trim().default(''),
  note: z.string().trim().default(''),
  paymentRequestId: z.uuid().nullable().optional(),
})
export type ExpenseInput = z.input<typeof expenseInput>
