import { z } from 'zod'

export const employeeSchema = z
  .object({
    id: z.string().uuid().optional(),
    fullName: z.string().trim().min(1, 'Nhập họ tên'),
    group: z.enum(['housekeeping', 'customer_service']),
    startDate: z.iso.date(),
    endDate: z.iso.date().nullable().default(null),
    bankName: z.string().trim().default(''),
    bankAccount: z.string().trim().default(''),
    bankAccountName: z.string().trim().default(''),
    userProfileId: z.string().uuid().nullable().default(null),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, {
    message: 'Ngày nghỉ phải từ ngày vào làm',
    path: ['endDate'],
  })
