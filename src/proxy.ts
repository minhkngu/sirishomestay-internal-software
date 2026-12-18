import { readUserId } from '@/lib/supabase/auth-user'
import { publicEnv } from '@/lib/env'
import { SESSION_ONLY_COOKIE, sessionCookieOptions } from '@/lib/supabase/session-cookie'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/** Làm mới phiên Supabase và chuyển người chưa đăng nhập về /login. */
export async function proxy(request: NextRequest) {
  // Bỏ qua request prefetch để tránh gọi làm mới token song song làm thu hồi phiên Supabase.
  if (request.headers.get('next-router-prefetch') === '1' || request.headers.get('purpose') === 'prefetch') {
    return NextResponse.next({ request })
  }
  let response = NextResponse.next({ request })
  const sessionOnly = request.cookies.has(SESSION_ONLY_COOKIE)
  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value))
        const previous = response
        response = NextResponse.next({ request })
        previous.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
        previous.headers.forEach((value, key) => {
          if (!key.startsWith('x-middleware-') && key !== 'set-cookie') response.headers.set(key, value)
        })
        list.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, sessionCookieOptions(options, sessionOnly)),
        )
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value))
      },
    },
  })
  const userId = await readUserId(supabase)
  const isLogin = request.nextUrl.pathname.startsWith('/login')
  const isPublicAuth =
    isLogin ||
    request.nextUrl.pathname === '/api/auth/telegram' ||
    request.nextUrl.pathname === '/api/telegram/webhook' ||
    request.nextUrl.pathname === '/api/schedules/telegram-notifications' ||
    request.nextUrl.pathname === '/api/telegram/scheduled-run'
  if (!userId && !isPublicAuth) {
    const redirect = NextResponse.redirect(new URL('/login', request.url))
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
    response.headers.forEach((value, key) => {
      if (!key.startsWith('x-middleware-') && key !== 'set-cookie') redirect.headers.set(key, value)
    })
    return redirect
  }
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
