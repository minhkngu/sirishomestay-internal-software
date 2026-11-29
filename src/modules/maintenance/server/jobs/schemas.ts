import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')

export const jobInputSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên việc'),
  facilityId: z.string().uuid('Chọn toà'),
  roomId: z.string().uuid().nullable().optional().default(null),
  intervalValue: z.number().int('Chu kỳ không hợp lệ').min(1, 'Chu kỳ tối thiểu là 1').max(365, 'Chu kỳ quá dài'),
  intervalUnit: z.enum(['day', 'week', 'month', 'year']),
  scheduleMode: z.enum(['from_completion', 'fixed']),
  anchorDate: isoDate,
  note: z.string().trim().default(''),
})

export const logDoneSchema = z.object({
  jobId: z.string().uuid(),
  doneOn: isoDate,
  doneByUserId: z.string().uuid().nullable().optional(),
  contactIds: z.array(z.string().uuid()).max(20).default([]),
  cost: z.number().int().min(0, 'Giá không được âm').nullable().optional(),
  note: z.string().trim().default(''),
})

export const jobFilterSchema = z.object({
  q: z.string().trim().optional(),
  facilityId: z.string().uuid().optional(),
  roomId: z.string().uuid().optional(),
  tab: z.enum(['due', 'all', 'off']).default('due'),
})
