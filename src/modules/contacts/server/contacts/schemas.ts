import { z } from 'zod'
import { CONTACT_LINK_ENTITIES } from '@/domain/contact-links'
import { CONTACT_GROUP_VALUES } from '../../domain/groups'

const phone = z
  .string()
  .trim()
  .min(6, 'Nhập số điện thoại')
  .regex(/^[0-9+().\-\s]+$/, 'Số điện thoại không hợp lệ')

export const contactInputSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên liên hệ'),
  phone,
  phone2: z.string().trim().default(''),
  group: z.enum(CONTACT_GROUP_VALUES).default('other'),
  note: z.string().trim().default(''),
  bankName: z.string().trim().max(100, 'Tên ngân hàng quá dài').default(''),
  bankAccount: z.string().trim().max(40, 'Số tài khoản quá dài').default(''),
  bankAccountName: z.string().trim().max(200, 'Tên chủ tài khoản quá dài').default(''),
  facilityId: z.string().uuid('Cơ sở không hợp lệ').nullable().optional().default(null),
})

export const setContactLinksSchema = z.object({
  entityType: z.enum(CONTACT_LINK_ENTITIES),
  entityId: z.string().uuid(),
  contactIds: z.array(z.string().uuid()).max(20, 'Tối đa 20 liên hệ'),
  role: z.string().trim().default(''),
})

export const contactFilterSchema = z.object({
  q: z.string().trim().optional(),
  group: z.enum(CONTACT_GROUP_VALUES).optional(),
  facilityId: z.string().uuid().optional(),
  includeArchived: z.boolean().optional().default(false),
})
