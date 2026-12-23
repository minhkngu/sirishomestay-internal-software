import { z } from 'zod'
import { PERMISSIONS } from '@/domain/access'

/** Vào hoặc đổi chế độ xem thử: tài khoản đích, kèm quyền và cơ sở chỉnh tạm (không có thì dùng quyền thật của đích). */
export const sandboxInput = z.object({
  targetUserId: z.uuid(),
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
  facilityIds: z.array(z.uuid()).optional(),
  allFacilities: z.boolean().optional(),
})
