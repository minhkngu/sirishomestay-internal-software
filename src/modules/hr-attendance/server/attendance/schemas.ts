import { z } from 'zod'
import { DEFAULT_SOCIAL_INSURANCE_RATE } from '@/domain/hr-insurance'
import { MAX_MONEY } from '@/domain/money'
const amount = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/)
  .refine((value) => Number(value) <= MAX_MONEY, 'Số tiền vượt giới hạn')
  .nullable()
  .default(null)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const scheduleDay = z
  .object({ start: time, end: time, breakMinutes: z.number().int().min(0).max(1439), breakStart: time.optional() })
  .refine((value) => {
    const minutes = (text: string) => {
      const [hour, minute] = text.split(':').map(Number)
      return hour * 60 + minute
    }
    const duration = (minutes(value.end) - minutes(value.start) + 1440) % 1440
    const breakOffset = value.breakStart ? (minutes(value.breakStart) - minutes(value.start) + 1440) % 1440 : null
    return (
      duration > 0 &&
      value.breakMinutes < duration &&
      (breakOffset === null || breakOffset + value.breakMinutes <= duration)
    )
  }, 'Khung giờ và thời gian nghỉ không hợp lệ')
  .nullable()
export const termsSchema = z.object({
  id: z.string().uuid().optional(),
  employeeId: z.string().uuid(),
  effectiveDate: z.iso.date(),
  hourlyRate: amount,
  shiftHourlyRates: z
    .record(
      z.string().uuid(),
      z
        .string()
        .regex(/^\d+(\.\d{1,2})?$/)
        .refine((value) => Number(value) <= MAX_MONEY, 'Số tiền vượt giới hạn'),
    )
    .default({}),
  monthlySalary: amount,
  overtimeRate: amount,
  fixedAllowance: amount,
  socialInsurance: amount,
  insuranceSalary: amount,
  socialInsuranceRate: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, 'Tỷ lệ BHXH không hợp lệ')
    .refine((value) => Number(value) <= 100, 'Tỷ lệ BHXH tối đa 100%')
    .default(DEFAULT_SOCIAL_INSURANCE_RATE),
  fixedAllowances: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Nhập tên phụ cấp').max(100),
        amount: z
          .string()
          .regex(/^\d+(\.\d{1,2})?$/)
          .refine((value) => Number(value) <= MAX_MONEY, 'Số tiền vượt giới hạn'),
      }),
    )
    .max(50)
    .default([]),
  allowanceNote: z.string().trim().max(500).default(''),
  monthlyDaysOff: z.number().int().min(0).max(27, 'Số ngày nghỉ tối đa 27').nullable().default(null),
  weeklySchedule: z
    .record(z.string().regex(/^[0-6]$/), scheduleDay)
    .nullable()
    .default(null),
})
export const holidaySchema = z.object({
  /** Ngày đang lưu của ngày lễ được sửa; bỏ trống khi thêm mới. */
  previousDay: z.iso.date().optional(),
  day: z.iso.date(),
  name: z.string().trim().min(1),
  multiplier: z
    .string()
    .regex(/^\d+(\.\d{1,4})?$/)
    .refine((v) => Number(v) > 0, 'Hệ số phải lớn hơn 0'),
})
const minuteDateTime = z.iso
  .datetime({ offset: true })
  .refine((value) => /:00(?:\.000)?(?:Z|[+-]\d{2}:\d{2})$/.test(value), 'Giờ phải theo phút')
const datetime = minuteDateTime.nullable().default(null)
export const attendanceSchema = z
  .object({
    id: z.string().uuid().optional(),
    employeeId: z.string().uuid(),
    shiftId: z.string().uuid().nullable().default(null),
    paidMinutes: z.number().int().min(0).nullable().default(null),
    day: z.iso.date(),
    kind: z.enum(['shift', 'unpaid_leave', 'paid_leave', 'overtime', 'holiday_work', 'variance']),
    noNotice: z.boolean().default(false),
    /** Chỉ dùng khi nhập Excel: ghi giờ vào–ra khi chưa có ca dự kiến; chưa tính lương cho đến khi xếp ca. */
    allowNoShift: z.boolean().default(false),
    actualStart: datetime,
    actualEnd: datetime,
    unpaidBreaks: z
      .array(
        z.object({ start: minuteDateTime, end: minuteDateTime }).refine((v) => Date.parse(v.end) > Date.parse(v.start)),
      )
      .default([]),
    note: z.string().trim().max(2000).default(''),
  })
  .refine((v) => !v.actualStart || !v.actualEnd || Date.parse(v.actualEnd) > Date.parse(v.actualStart), {
    path: ['actualEnd'],
    message: 'Giờ ra phải sau giờ vào',
  })
  .refine((v) => !v.noNotice || v.kind === 'unpaid_leave', {
    path: ['noNotice'],
    message: 'Chỉ ngày nghỉ mới ghi không báo trước',
  })
export const generateSchema = z.object({ employeeId: z.string().uuid(), weekStart: z.iso.date() })
