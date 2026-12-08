import { and, asc, eq } from 'drizzle-orm'
import { roles, userProfiles, userFacilities, userPermissions } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, PERMISSION_LABELS, type AccessContext, type Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import { assertDeleteNeedsUse } from '../roles/service'
import { userAccessInput, userProfileInput, type UserAccessInput, type UserProfileInput } from './schemas'

export type { UserAccessInput }

const SELF_LOCK = 'Không thể tự gỡ quyền quản trị của chính bạn'

function parseOrThrow<T>(
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: import('zod').ZodError } },
  input: unknown,
): T {
  const parsed = schema.safeParse(input)
  if (parsed.success) return parsed.data
  const fieldErrors: Record<string, string> = {}
  for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? '_')] ??= issue.message
  throw new ValidationError(parsed.error.issues[0]?.message ?? 'Thông tin chưa hợp lệ', fieldErrors)
}

/** Kiểm dữ liệu quyền và chống tự nâng quyền; trả về danh sách quyền đã bỏ trùng. */
async function checkAccess(
  tx: Pick<DB, 'select'>,
  ctx: AccessContext,
  input: { isAdmin: boolean; roleId: string | null; permissions: Permission[] },
): Promise<Permission[]> {
  const permissions = [...new Set(input.permissions)]
  assertDeleteNeedsUse(permissions)
  if (input.roleId) {
    const [role] = await tx.select().from(roles).where(eq(roles.id, input.roleId))
    if (!role) throw new ValidationError('Không tìm thấy vai trò', { roleId: 'Không tìm thấy vai trò' })
    if (role.isSystem && !input.isAdmin)
      throw new ValidationError('Vai trò Admin cần bật quyền admin', { roleId: 'Vai trò Admin cần bật quyền admin' })
  }
  return permissions
}

/** Chỉ admin được thêm, sửa, khoá, xoá người dùng khác. */
function assertAdmin(ctx: AccessContext): void {
  if (!ctx.isAdmin) throw new ForbiddenError()
}

/** Đặt mật khẩu: admin đặt cho bất kỳ ai; người khác chỉ đổi được mật khẩu của chính mình. */
export async function assertCanSetPassword(db: Pick<DB, 'select'>, ctx: AccessContext, userId: string): Promise<void> {
  if (!ctx.isAdmin && userId !== ctx.userId) throw new ForbiddenError()
  const [target] = await db.select({ id: userProfiles.id }).from(userProfiles).where(eq(userProfiles.id, userId))
  if (!target) throw new ValidationError('Không tìm thấy người dùng')
}

/** Thay toàn bộ cơ sở, quyền, vai trò và trạng thái của người dùng. */
export async function saveUserAccess(db: DB, ctx: AccessContext, userId: string, rawInput: unknown): Promise<void> {
  assertAdmin(ctx)
  const input = parseOrThrow(userAccessInput, rawInput)
  if (userId === ctx.userId && (!input.isActive || (ctx.isAdmin && !input.isAdmin))) {
    throw new ValidationError(SELF_LOCK)
  }
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(userProfiles).where(eq(userProfiles.id, userId))
    if (!before) throw new ValidationError('Không tìm thấy người dùng')
    const permissions = await checkAccess(tx, ctx, input)
    const oldFacilities = await tx.select().from(userFacilities).where(eq(userFacilities.userId, userId))
    const oldPermissions = await tx.select().from(userPermissions).where(eq(userPermissions.userId, userId))

    await tx
      .update(userProfiles)
      .set({
        fullName: input.fullName,
        isActive: input.isActive,
        isAdmin: input.isAdmin,
        roleId: input.roleId,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.id, userId))
    await tx.delete(userFacilities).where(eq(userFacilities.userId, userId))
    await tx.delete(userPermissions).where(eq(userPermissions.userId, userId))
    // Admin có mọi quyền ở mọi cơ sở nên không giữ dòng quyền hay cơ sở riêng
    const facilityIds = input.isAdmin ? [] : [...new Set(input.facilityIds)]
    const savedPermissions = input.isAdmin ? [] : permissions
    if (facilityIds.length)
      await tx.insert(userFacilities).values(facilityIds.map((facilityId) => ({ userId, facilityId })))
    if (savedPermissions.length)
      await tx.insert(userPermissions).values(savedPermissions.map((permission) => ({ userId, permission })))

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'user',
      summary: 'Sửa người dùng',
      entityId: userId,
      before: {
        fullName: before.fullName,
        isActive: before.isActive,
        isAdmin: before.isAdmin,
        roleId: before.roleId,
        facilityIds: oldFacilities.map((f) => f.facilityId),
        permissions: oldPermissions.map((p) => p.permission),
      },
      after: {
        fullName: input.fullName,
        isActive: input.isActive,
        isAdmin: input.isAdmin,
        roleId: input.roleId,
        facilityIds,
        permissions: savedPermissions,
      },
    })
  })
}

/** Lỗi khoá ngoại (23503) có thể nằm ở `cause` của lỗi do driver bọc. */
function isForeignKeyViolation(e: unknown): boolean {
  for (
    let cur = e as { code?: string; cause?: unknown } | undefined, i = 0;
    cur && i < 4;
    cur = cur.cause as typeof cur, i++
  )
    if (cur.code === '23503') return true
  return false
}

/** Xoá hồ sơ người dùng (quyền, cơ sở xoá theo). Người đã ghi nhận dữ liệu thì không xoá được, nên khoá tài khoản. */
export async function deleteUserProfile(db: DB, ctx: AccessContext, userId: string): Promise<void> {
  assertAdmin(ctx)
  if (userId === ctx.userId) throw new ValidationError('Không thể tự xoá tài khoản của chính bạn')
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(userProfiles).where(eq(userProfiles.id, userId))
    if (!before) throw new ValidationError('Không tìm thấy người dùng')
    try {
      await tx.transaction(async (inner) => {
        await inner.delete(userProfiles).where(eq(userProfiles.id, userId))
      })
    } catch (e) {
      if (isForeignKeyViolation(e))
        throw new ValidationError('Người dùng đã có dữ liệu ghi nhận, không xoá được. Hãy khoá tài khoản thay vì xoá.')
      throw e
    }
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'user',
      entityId: userId,
      summary: `Xoá người dùng ${before.email}`,
      before: { email: before.email, fullName: before.fullName, isAdmin: before.isAdmin, roleId: before.roleId },
    })
  })
}

/** Tạo profile + quyền cho người dùng Supabase vừa tạo. */
export async function createUserProfile(
  db: DB,
  ctx: AccessContext,
  authUserId: string,
  rawInput: unknown,
): Promise<void> {
  assertAdmin(ctx)
  const input: UserProfileInput = parseOrThrow(userProfileInput, rawInput)
  await db.transaction(async (tx) => {
    const permissions = await checkAccess(tx, ctx, input)
    await tx.insert(userProfiles).values({
      id: authUserId,
      email: input.email,
      fullName: input.fullName,
      isAdmin: input.isAdmin,
      roleId: input.roleId,
    })
    const facilityIds = input.isAdmin ? [] : [...new Set(input.facilityIds)]
    const savedPermissions = input.isAdmin ? [] : permissions
    if (facilityIds.length)
      await tx.insert(userFacilities).values(facilityIds.map((facilityId) => ({ userId: authUserId, facilityId })))
    if (savedPermissions.length)
      await tx
        .insert(userPermissions)
        .values(savedPermissions.map((permission) => ({ userId: authUserId, permission })))
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'user',
      summary: 'Tạo người dùng',
      entityId: authUserId,
      // Liệt kê từng trường để không lọt dữ liệu nhạy cảm vào nhật ký
      after: {
        email: input.email,
        fullName: input.fullName,
        isAdmin: input.isAdmin,
        roleId: input.roleId,
        facilityIds,
        permissions: savedPermissions,
      },
    })
  })
}

export type DemoAccount = { email: string; fullName: string; permissions: Permission[]; facilityIds: string[] }

/** Tài khoản mẫu (is_demo) đang hoạt động — dùng cho nút "đăng nhập nhanh" ở demo mode. */
export async function listDemoAccounts(db: Pick<DB, 'select'>): Promise<DemoAccount[]> {
  const users = await db
    .select()
    .from(userProfiles)
    .where(and(eq(userProfiles.isDemo, true), eq(userProfiles.isActive, true)))
    .orderBy(asc(userProfiles.fullName))
  const [uf, up] = await Promise.all([db.select().from(userFacilities), db.select().from(userPermissions)])
  return users.map((u) => ({
    email: u.email,
    fullName: u.fullName,
    facilityIds: uf.filter((x) => x.userId === u.id).map((x) => x.facilityId),
    permissions: up.filter((x) => x.userId === u.id).map((x) => x.permission as Permission),
  }))
}

/** Bật, tắt một quyền của người dùng, giữ nguyên các quyền và cơ sở khác. Admin vốn có mọi quyền. */
export async function setUserPermission(
  db: DB,
  ctx: AccessContext,
  userId: string,
  permission: Permission,
  granted: boolean,
): Promise<void> {
  assertAdmin(ctx)
  await db.transaction(async (tx) => {
    const [user] = await tx.select().from(userProfiles).where(eq(userProfiles.id, userId))
    if (!user) throw new ValidationError('Không tìm thấy người dùng')
    if (user.isAdmin) return
    const where = and(eq(userPermissions.userId, userId), eq(userPermissions.permission, permission))
    const had = (await tx.select().from(userPermissions).where(where)).length > 0
    if (had === granted) return
    if (granted) await tx.insert(userPermissions).values({ userId, permission })
    else await tx.delete(userPermissions).where(where)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'user',
      entityId: userId,
      summary: `${granted ? 'Cấp' : 'Bỏ'} quyền ${PERMISSION_LABELS[permission]} cho ${user.fullName}`,
    })
  })
}
