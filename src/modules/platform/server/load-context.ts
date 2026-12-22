import { eq, sql } from 'drizzle-orm'
import { facilities, userProfiles, userFacilities, userPermissions } from '@/db'
import type { DB } from '@/db/client'
import { PERMISSIONS, type AccessContext, type Permission } from '@/domain/access'

/** Đọc profile, cơ sở và nhóm quyền của người dùng; null nếu không có profile hoặc đã bị khoá. */
export async function loadAccessContext(db: DB, userId: string): Promise<AccessContext | null> {
  const [[profile], perms, facs, [total]] = await Promise.all([
    db.select().from(userProfiles).where(eq(userProfiles.id, userId)),
    db.select().from(userPermissions).where(eq(userPermissions.userId, userId)),
    db.select().from(userFacilities).where(eq(userFacilities.userId, userId)),
    db.select({ n: sql<number>`count(*)::int` }).from(facilities),
  ])
  if (!profile || !profile.isActive) return null
  const permissions = new Set(
    perms.map((p) => p.permission).filter((p): p is Permission => (PERMISSIONS as readonly string[]).includes(p)),
  )
  return {
    userId,
    email: profile.email,
    fullName: profile.fullName,
    permissions,
    facilityIds: new Set(facs.map((f) => f.facilityId)),
    facilityCount: total?.n ?? 0,
    isAdmin: profile.isAdmin,
  }
}
