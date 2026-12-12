import { z } from 'zod'
const minuteDateTime = z.iso
  .datetime({ offset: true })
  .refine((value) => /:00(?:\.000)?(?:Z|[+-]\d{2}:\d{2})$/.test(value), 'Giờ phải theo phút')
export const shiftSchema = z
  .object({
    id: z.string().uuid().optional(),
    employeeId: z.string().uuid(),
    templateId: z.string().uuid().nullable().optional(),
    startsAt: minuteDateTime,
    endsAt: minuteDateTime,
    note: z.string().trim().max(2000).default(''),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), {
    path: ['endsAt'],
    message: 'Giờ kết thúc phải sau giờ bắt đầu',
  })
export const daySchema = z.iso.date()
export const moveShiftSchema = z.object({
  id: z.string().uuid(),
  employeeId: z.string().uuid(),
  day: daySchema,
  expectedEmployeeId: z.string().uuid(),
  expectedStartsAt: minuteDateTime,
  expectedEndsAt: minuteDateTime,
})
