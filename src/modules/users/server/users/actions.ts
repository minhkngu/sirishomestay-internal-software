'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import {
  assertNotSandbox,
  getAccessContext,
  recordAudit,
  unlinkTelegramAccount,
  type AfterDeactivate,
} from '@/modules/platform'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { ForbiddenError } from '@/domain/access'
import { toActionResult, type ActionResult } from '@/lib/action-result'
import { ValidationError } from '@/domain/errors'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { passwordInput, userInput, userUpdateInput } from './schemas'
import { assertCanSetPassword, createUserProfile, deleteUserProfile, saveUserAccess } from './service'

/** Lỗi mật khẩu của Supabase (chính sách độ mạnh) thành lỗi ở ô mật khẩu. */
function passwordError(message: string | undefined): ValidationError | null {
  if (!message || /already|registered/i.test(message) || !/password/i.test(message)) return null
  const text = 'Mật khẩu chưa đủ mạnh theo cài đặt hệ thống'
  return new ValidationError(text, { password: text })
}

function fieldErrorsOf(error: import('zod').ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) out[String(issue.path[0] ?? '_')] ??= issue.message
  return out
}

export async function createUser(input: unknown): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertNotSandbox(ctx) // tạo tài khoản đăng nhập là việc thật, rollback không huỷ được
    // Kiểm trước khi tạo tài khoản đăng nhập để người không phải admin không để lại tài khoản mồ côi
    if (!ctx.isAdmin) throw new ForbiddenError()
    const parsed = userInput.safeParse(input)
    if (!parsed.success) throw new ValidationError('Thông tin chưa hợp lệ', fieldErrorsOf(parsed.error))
    const { password, ...profile } = parsed.data
    const admin = supabaseAdmin()
    const { data, error } = await admin.auth.admin.createUser({
      email: profile.email,
      password,
      email_confirm: true,
    })
    if (error || !data.user) {
      throw (
        passwordError(error?.message) ??
        new ValidationError(
          /already|registered/i.test(error?.message ?? '')
            ? 'Email đã được sử dụng'
            : 'Không tạo được tài khoản đăng nhập',
          { email: 'Email đã được sử dụng' },
        )
      )
    }
    try {
      await createUserProfile(db, ctx, data.user.id, profile)
    } catch (e) {
      await admin.auth.admin.deleteUser(data.user.id)
      throw e
    }
    revalidatePath('/users')
    return { id: data.user.id }
  })
}

/** Báo tin sau khi khoá tài khoản (người theo dõi vừa được chuyển thành người thực hiện). */
function notifyAfter(after: AfterDeactivate[]) {
  if (after.length === 0) return
  runAfterSafe(async () => {
    for (const next of after) await next(db)
  })
}

export async function updateUser(id: string, input: unknown): Promise<ActionResult> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const parsed = userUpdateInput.safeParse(input)
    if (!parsed.success) throw new ValidationError('Thông tin chưa hợp lệ', fieldErrorsOf(parsed.error))
    notifyAfter(await saveUserAccess(db, ctx, id, parsed.data))
    revalidatePath('/users')
  })
}

export async function setUserActive(id: string, active: boolean): Promise<ActionResult> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    if (!ctx.isAdmin) throw new ForbiddenError()
    const { listUsers } = await import('./queries')
    const user = (await listUsers(db, ctx)).find((u) => u.id === id)
    if (!user) throw new ValidationError('Không tìm thấy người dùng')
    const after = await saveUserAccess(db, ctx, id, {
      fullName: user.fullName,
      facilityIds: user.facilityIds,
      allFacilities: user.allFacilities,
      permissions: user.ownPermissions,
      isAdmin: user.isAdmin,
      roleIds: user.roleIds,
      isActive: active,
    })
    notifyAfter(after)
    revalidatePath('/users')
  })
}

export async function setUserPassword(id: string, input: unknown): Promise<ActionResult> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertNotSandbox(ctx)
    await assertCanSetPassword(db, ctx, id)
    const parsed = passwordInput.safeParse(input)
    if (!parsed.success) throw new ValidationError('Thông tin chưa hợp lệ', fieldErrorsOf(parsed.error))
    const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password: parsed.data.password })
    if (error) throw passwordError(error.message) ?? new ValidationError('Không đặt được mật khẩu')
    // Không ghi mật khẩu hay giá trị cũ/mới vào nhật ký
    await recordAudit(db, ctx, {
      action: 'update',
      entity: 'user_password',
      summary: 'Đặt mật khẩu người dùng',
      entityId: id,
    })
  })
}

/** Xoá hồ sơ rồi xoá tài khoản đăng nhập; hồ sơ không xoá được thì giữ nguyên cả hai. */
export async function deleteUser(id: string): Promise<ActionResult> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertNotSandbox(ctx)
    await deleteUserProfile(db, ctx, id)
    const { error } = await supabaseAdmin().auth.admin.deleteUser(id)
    if (error) throw new ValidationError('Đã xoá hồ sơ nhưng chưa xoá được tài khoản đăng nhập')
    revalidatePath('/users')
  })
}

export async function unlinkUserTelegram(id: string): Promise<ActionResult> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await unlinkTelegramAccount(db, ctx, id)
    revalidatePath('/users')
    revalidatePath(`/users/${id}`)
  })
}
