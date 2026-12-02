import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')
const money = z.number().int('Số tiền không hợp lệ').positive('Số tiền phải lớn hơn 0')

export const createPurchaseSchema = z.object({
  assetId: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Nhập tên món hàng'),
  category: z.string().trim().default(''),
  facilityId: z.string().uuid('Chọn cơ sở'),
  quantity: z.number().int('Số lượng không hợp lệ').min(1, 'Số lượng phải từ 1').default(1),
  expectedPrice: z.number().int().min(0, 'Giá dự kiến không hợp lệ').default(0),
  contactIds: z.array(z.string().uuid()).max(20).default([]),
  note: z.string().trim().default(''),
})

export const updatePurchaseSchema = createPurchaseSchema
  .pick({ name: true, category: true, quantity: true, expectedPrice: true })
  .extend({
    contactIds: z.array(z.string().uuid()).max(20).optional(),
  })

export const spendSchema = z.object({
  assetId: z.string().uuid(),
  purchaseKind: z.enum(['deposit', 'payment']),
  amount: money,
  occurredOn: isoDate,
  note: z.string().trim().default(''),
})

export const patchSpendSchema = spendSchema.omit({ assetId: true })

export const receiveSchema = z.object({
  assetId: z.string().uuid(),
  receivedOn: isoDate,
  receivedBy: z.string().uuid().optional(),
  note: z.string().trim().default(''),
})

export const allocateSchema = z.object({
  assetId: z.string().uuid(),
  to: z.object({ kind: z.enum(['room', 'common', 'warehouse']), id: z.string().uuid() }),
  note: z.string().trim().default(''),
})

export const purchaseFilterSchema = z.object({
  q: z.string().trim().optional(),
  facilityId: z.string().uuid().optional(),
  status: z.enum(['ordered', 'received', 'allocated']).optional(),
})
