import { z } from 'zod'
import { parseFlexibleDate } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { CONTACT_CHANNELS, GUEST_ID_TYPES, STAY_STATUSES } from '../../domain/constants'

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
  .refine((v) => parseFlexibleDate(v) === v, 'Ngày không tồn tại')
const optionalIsoDate = z
  .union([isoDate, z.literal(''), z.null(), z.undefined()])
  .transform((v) => (v ? v : null))
  .optional()
  .default(null)

export const guestInputSchema = z.object({
  id: z.string().uuid().optional(),
  /** Mã khách khi chọn người đã có hồ sơ chung. */
  tenantId: z.string().uuid().optional(),
  isPrimary: z.boolean().optional(),
  fullName: z.string().trim().min(1, 'Nhập họ tên khách'),
  nationality: z.string().trim().default(''),
  phone: z.string().trim().default(''),
  email: z.string().trim().default(''),
  idType: z.enum(GUEST_ID_TYPES).default('passport'),
  idNumber: z.string().trim().default(''),
  isVisaFree: z.boolean().default(false),
  visaExpiry: optionalIsoDate,
  note: z.string().trim().default(''),
})

export const createStaySchema = z
  .object({
    facilityId: z.string().uuid('Cơ sở không hợp lệ').nullable().optional().default(null),
    roomId: z.string().uuid('Phòng không hợp lệ').nullable().optional().default(null),
    checkInDate: optionalIsoDate,
    checkOutDate: optionalIsoDate,
    contactChannel: z.enum(CONTACT_CHANNELS).default('zalo'),
    contactHandle: z.string().trim().default(''),
    note: z.string().trim().default(''),
    guests: z.array(guestInputSchema).min(1, 'Cần ít nhất 1 khách'),
  })
  .refine((d) => !d.checkInDate || !d.checkOutDate || d.checkOutDate > d.checkInDate, {
    message: 'Ngày trả phòng phải sau ngày nhận phòng',
    path: ['checkOutDate'],
  })

export const updateStayDatesSchema = z.object({
  stayId: z.string().uuid(),
  checkInDate: isoDate.optional(),
  checkOutDate: isoDate,
})

export const changeStayRoomSchema = z.object({
  stayId: z.string().uuid(),
  newRoomId: z.string().uuid('Chọn phòng mới'),
  pendingTaskAction: z.enum(['move', 'delete', 'keep']).default('move'),
})

export const checkoutStaySchema = z.object({
  stayId: z.string().uuid(),
  effectiveDate: isoDate.optional(),
})

export const cancelStaySchema = z.object({
  stayId: z.string().uuid(),
})

export const deleteStaySchema = z.object({
  stayId: z.string().uuid(),
})

export const upsertGuestSchema = guestInputSchema.extend({
  stayId: z.string().uuid(),
})

export const removeGuestSchema = z.object({
  stayId: z.string().uuid(),
  guestId: z.string().uuid(),
})

export const updateStayContactSchema = z.object({
  stayId: z.string().uuid(),
  contactChannel: z.enum(CONTACT_CHANNELS),
  contactHandle: z.string().trim().default(''),
  note: z.string().trim().default(''),
})

export const stayListFilterSchema = z
  .object({
    facilityId: z.string().uuid().optional(),
    status: z.enum(STAY_STATUSES).optional(),
  })
  .optional()

export function parseWithValidation<T>(schema: z.ZodType<T>, input: unknown): T {
  const res = schema.safeParse(input)
  if (!res.success) {
    const first = res.error.issues[0]
    const field = first?.path?.[0] ? String(first.path[0]) : undefined
    throw new ValidationError(first?.message ?? 'Dữ liệu không hợp lệ', field ? { [field]: first.message } : undefined)
  }
  return res.data
}
