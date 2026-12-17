import { z } from 'zod'
import { bankAccountSchema } from '@/modules/platform'

export const facilityInput = z.object({
  code: z.string().trim().min(1, 'Nhập mã cơ sở').max(20),
  name: z.string().trim().min(1, 'Nhập tên cơ sở'),
  address: z.string().trim().default(''),
  note: z.string().trim().default(''),
  expectedInvoiceDay: z.number().int().min(1, 'Ngày từ 1 đến 28').max(28, 'Ngày từ 1 đến 28').default(5),
})
export const facilityUpdateInput = facilityInput
  .partial()
  .extend({
    isActive: z.boolean().optional(),
    bankAccount: bankAccountSchema.nullable().optional(),
    commonLocations: z.array(z.string().trim().min(1).max(60)).optional(),
    /** Vị trí chấm công: toạ độ cùng có hoặc cùng bỏ trống; bán kính trống là dùng mặc định trong Cài đặt. */
    latitude: z.number().min(-90, 'Vĩ độ từ -90 đến 90').max(90, 'Vĩ độ từ -90 đến 90').nullable().optional(),
    longitude: z
      .number()
      .min(-180, 'Kinh độ từ -180 đến 180')
      .max(180, 'Kinh độ từ -180 đến 180')
      .nullable()
      .optional(),
    checkinRadiusM: z
      .number()
      .int()
      .min(20, 'Bán kính từ 20 đến 2000 m')
      .max(2000, 'Bán kính từ 20 đến 2000 m')
      .nullable()
      .optional(),
  })
  .refine((v) => (v.latitude === undefined) === (v.longitude === undefined), {
    message: 'Nhập đủ vĩ độ và kinh độ',
    path: ['longitude'],
  })
  .refine((v) => v.latitude === undefined || (v.latitude === null) === (v.longitude === null), {
    message: 'Nhập đủ vĩ độ và kinh độ',
    path: ['longitude'],
  })
export type FacilityInput = z.input<typeof facilityInput>
