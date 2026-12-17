import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
const money = z.number().int('Số tiền không hợp lệ').positive('Số tiền phải lớn hơn 0')

export const createPurchaseSchema = z
  .object({
    modelId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    facilityId: z.string().uuid('Chọn cơ sở').nullable().optional(),
    categoryId: z.string().uuid().optional(),
    name: z.string().trim().optional(),
    brand: z.string().trim().default(''),
    model: z.string().trim().default(''),
    trackingGroup: z.enum(['asset', 'stock']).optional(),
    quantity: z.number().int('Số lượng không hợp lệ').min(1, 'Số lượng phải từ 1').default(1),
    expectedPrice: z.number().int().min(0, 'Giá dự kiến không hợp lệ').optional(),
    contactIds: z.array(z.string().uuid()).max(20).default([]),
    note: z.string().trim().default(''),
  })
  .refine((d) => !!(d.modelId || d.assetId || d.name), { message: 'Chọn mẫu chuẩn hoặc nhập tên món hàng' })

export const updatePurchaseSchema = z.object({
  modelId: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Nhập tên món hàng').optional(),
  brand: z.string().trim().default(''),
  model: z.string().trim().default(''),
  quantity: z.number().int('Số lượng không hợp lệ').min(1, 'Số lượng phải từ 1').default(1),
  expectedPrice: z.number().int().min(0, 'Giá dự kiến không hợp lệ').default(0),
  note: z.string().trim().default(''),
  contactIds: z.array(z.string().uuid()).max(20).optional(),
})

export const spendSchema = z.object({
  purchaseId: z.string().uuid(),
  purchaseKind: z.enum(['deposit', 'payment']),
  amount: money,
  occurredOn: isoDate,
  note: z.string().trim().default(''),
  /** Chỉ dùng khi nhân viên ứng tiền trả trước. */
  advancedByUserId: z.string().uuid().nullable().optional(),
  advancedByEmployeeId: z.string().uuid().nullable().optional(),
})

export const patchSpendSchema = spendSchema.omit({ purchaseId: true })

export const receiveSchema = z.object({
  purchaseId: z.string().uuid(),
  facilityId: z.string().uuid('Chọn cơ sở nhận hàng').optional(),
  receivedOn: isoDate,
  receivedBy: z.string().uuid().optional(),
  to: z.object({ kind: z.enum(['warehouse', 'common', 'room']), id: z.string().uuid() }).optional(),
  locationNote: z.string().trim().default(''),
  note: z.string().trim().default(''),
})

export const allocateAssetsSchema = z.object({
  purchaseId: z.string().uuid(),
  assetIds: z.array(z.string().uuid()).min(1, 'Chọn ít nhất một tài sản').optional(),
  to: z.object({ kind: z.enum(['room', 'common', 'warehouse']), id: z.string().uuid() }),
  locationNote: z.string().trim().default(''),
  note: z.string().trim().default(''),
})

export const purchaseFilterSchema = z.object({
  q: z.string().trim().optional(),
  facilityId: z.string().uuid().optional(),
  status: z.enum(['ordered', 'received', 'allocated']).optional(),
  group: z.enum(['asset', 'stock']).optional(),
})
