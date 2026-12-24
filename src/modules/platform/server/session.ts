import { cache } from 'react'
import { readUserId } from '@/lib/supabase/auth-user'
import type { AccessContext } from '@/domain/access'
import { loadAccessContext } from './load-context'
import { resolveSandbox } from './sandbox/resolve'
import { SANDBOX_COOKIE } from './sandbox/state'
import { withXray, xrayStore } from './sandbox/xray'

export { loadAccessContext }

/**
 * Quyền của người đăng nhập thật, nạp một lần cho cả yêu cầu; dùng chung cho quyền thật và chế độ xem thử.
 * `null` khi chưa đăng nhập hoặc tài khoản không còn hiệu lực. Không bao giờ chuyển hướng.
 */
const loadRealContext = cache(async (): Promise<AccessContext | null> => {
  const { createSupabaseServerClient } = await import('@/lib/supabase/server')
  const { db } = await import('@/db/client')
  const userId = await readUserId(await createSupabaseServerClient())
  return userId ? loadAccessContext(db, userId) : null
})

/** Người dùng thật đang đăng nhập (từ Supabase Auth); chuyển về /login nếu chưa đăng nhập hoặc bị khoá. Bỏ qua chế độ xem thử. */
export const getRealAccessContext = cache(async (): Promise<AccessContext> => {
  const ctx = await loadRealContext()
  if (ctx) return ctx
  const { redirect } = await import('next/navigation')
  return redirect('/login')
})

/**
 * Ngữ cảnh xem thử của quản trị viên đang đăng nhập, hoặc null. Không có cookie thì trả null mà không đụng DB;
 * không bao giờ chuyển hướng (chạy được cả ở thao tác chưa đăng nhập).
 */
export const getSandboxContext = cache(async (): Promise<AccessContext | null> => {
  let raw: string | undefined
  try {
    const { cookies } = await import('next/headers')
    raw = (await cookies()).get(SANDBOX_COOKIE)?.value
  } catch {
    return null // ngoài một request (test, tác vụ nền)
  }
  if (!raw) return null
  const { db } = await import('@/db/client')
  const real = await loadRealContext()
  const sandboxed = real ? await resolveSandbox(db, real, raw) : null
  // cache() gọi một lần cho mỗi yêu cầu nên mỗi lần dựng trang là một lần đánh giá riêng.
  return sandboxed ? withXray(sandboxed, xrayStore, crypto.randomUUID().slice(0, 8)) : null
})

/** Người dùng đang thao tác: tài khoản đang xem thử nếu quản trị viên bật chế độ xem thử, không thì người đăng nhập thật. */
export const getAccessContext = cache(async (): Promise<AccessContext> => {
  return (await getSandboxContext()) ?? (await getRealAccessContext())
})
