import { cache } from 'react'
import { readUserId } from '@/lib/supabase/auth-user'
import type { AccessContext } from '@/domain/access'
import { loadAccessContext } from './load-context'
import { resolveSandbox } from './sandbox/resolve'
import { SANDBOX_COOKIE } from './sandbox/state'

export { loadAccessContext }

/** Người dùng thật đang đăng nhập (từ Supabase Auth); chuyển về /login nếu chưa đăng nhập hoặc bị khoá. Bỏ qua chế độ xem thử. */
export const getRealAccessContext = cache(async (): Promise<AccessContext> => {
  const { redirect } = await import('next/navigation')
  const { createSupabaseServerClient } = await import('@/lib/supabase/server')
  const { db } = await import('@/db/client')
  const supabase = await createSupabaseServerClient()
  const userId = await readUserId(supabase)
  if (!userId) return redirect('/login')
  const ctx = await loadAccessContext(db, userId)
  if (!ctx) return redirect('/login')
  return ctx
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
  const { createSupabaseServerClient } = await import('@/lib/supabase/server')
  const { db } = await import('@/db/client')
  const userId = await readUserId(await createSupabaseServerClient())
  if (!userId) return null
  const real = await loadAccessContext(db, userId)
  return real ? resolveSandbox(db, real, raw) : null
})

/** Người dùng đang thao tác: tài khoản đang xem thử nếu quản trị viên bật chế độ xem thử, không thì người đăng nhập thật. */
export const getAccessContext = cache(async (): Promise<AccessContext> => {
  return (await getSandboxContext()) ?? (await getRealAccessContext())
})
