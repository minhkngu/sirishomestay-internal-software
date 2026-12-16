import { and, eq } from 'drizzle-orm'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, canView, ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'

/** Mặc định đòi quyền Sửa (cho thao tác ghi); hàm đọc truyền `view` để chấp nhận quyền Xem. */
export function assertCanAccessHousekeeping(ctx: AccessContext, facilityId?: string, view = false) {
  if (facilityId !== undefined && !ctx.isAdmin && !ctx.facilityIds.has(facilityId)) {
    throw new NotFoundError()
  }
  const has = view ? canView : can
  if (!has(ctx, 'housekeeping') && !has(ctx, 'short_term_guests')) {
    throw new ForbiddenError()
  }
}

export async function assertValidAssignee(db: DB, assignedTo: string | null | undefined) {
  if (!assignedTo) return
  const [user] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .where(and(eq(userProfiles.id, assignedTo), eq(userProfiles.isActive, true)))
  if (!user) {
    throw new ValidationError('Nhân viên phụ trách không hợp lệ', {
      assignedTo: 'Nhân viên không tồn tại hoặc đã bị khoá',
    })
  }
}
