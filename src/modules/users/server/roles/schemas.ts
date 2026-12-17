import { z } from 'zod'
import { PERMISSIONS } from '@/domain/access'

export const roleInput = z.object({
  name: z.string().trim().min(1, 'Nhập tên vai trò').max(60, 'Tên vai trò tối đa 60 ký tự'),
  permissions: z.array(z.enum(PERMISSIONS)),
})

export type RoleInput = z.infer<typeof roleInput>
