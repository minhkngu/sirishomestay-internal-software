import { z } from 'zod'
import { parseFlexibleDate } from '@/domain/dates'
import { HOUSEKEEPING_STATUSES } from '../../domain/constants'

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
  .refine((v) => parseFlexibleDate(v) === v, 'Ngày không tồn tại')
const monthStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng không hợp lệ (YYYY-MM)')

export const listMonthSchema = z.object({
  month: monthStr,
  facilityId: z.string().uuid().optional(),
  status: z.enum(HOUSEKEEPING_STATUSES).optional(),
  assignedTo: z.string().uuid().optional(),
  today: isoDate.optional(),
})

export const listTomorrowSchema = z
  .object({
    facilityId: z.string().uuid().optional(),
    today: isoDate.optional(),
  })
  .optional()

export const createManualTaskSchema = z.object({
  facilityId: z.string().uuid('Chọn cơ sở'),
  roomId: z.string().uuid('Chọn phòng'),
  stayId: z.string().uuid().nullable().optional(),
  tenantId: z.string().uuid('Khách không hợp lệ').nullable().optional(),
  scheduledDate: isoDate,
  assignedTo: z.string().uuid().nullable().optional(),
  note: z.string().trim().default(''),
})

export const moveTaskSchema = z.object({
  taskId: z.string().uuid(),
  scheduledDate: isoDate,
  sortOrder: z.number().int().min(0).default(0),
})

export const updateTaskSchema = z.object({
  taskId: z.string().uuid(),
  status: z.enum(HOUSEKEEPING_STATUSES).optional(),
  assignedTo: z.string().uuid().nullable().optional(),
  note: z.string().trim().optional(),
  guestNotified: z.boolean().optional(),
})

export const deleteTaskSchema = z.object({
  taskId: z.string().uuid(),
})

export const generateAutoTasksSchema = z
  .object({
    stayId: z.string().uuid().nullable().optional(),
    tenantId: z.string().uuid('Khách không hợp lệ').nullable().optional(),
    facilityId: z.string().uuid().optional(),
    roomId: z.string().uuid().optional(),
    checkInDate: isoDate.optional(),
    checkOutDate: isoDate.optional(),
    assignedTo: z.string().uuid().nullable().optional(),
    note: z.string().trim().default(''),
  })
  .refine(
    (d) => Boolean(d.stayId) || Boolean(d.facilityId && d.roomId && d.checkInDate && d.checkOutDate),
    'Chọn lượt khách hoặc nhập đủ cơ sở, phòng và ngày đến/đi',
  )

const scheduleBase = {
  facilityId: z.string().uuid('Chọn cơ sở'),
  roomId: z.string().uuid('Chọn phòng'),
  assignedTo: z.string().uuid().nullable().optional(),
  note: z.string().trim().default(''),
}
const scheduleDates = z.array(isoDate).min(1, 'Thêm ít nhất một ngày')

export const createScheduleSchema = z.discriminatedUnion('kind', [
  z.object({
    ...scheduleBase,
    kind: z.literal('weekly'),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1, 'Chọn ít nhất một thứ'),
    startDate: isoDate,
  }),
  z.object({ ...scheduleBase, kind: z.literal('dates'), dates: scheduleDates }),
])

export const addScheduleDatesSchema = z.object({ scheduleId: z.string().uuid(), dates: scheduleDates })

export const removeScheduleSchema = z.object({ scheduleId: z.string().uuid() })
