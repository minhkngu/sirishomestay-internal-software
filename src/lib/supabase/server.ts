import { publicEnv } from '@/lib/env'
import { SESSION_ONLY_COOKIE, sessionCookieOptions } from '@/lib/supabase/session-cookie'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createSupabaseServerClient({ sessionOnly }: { sessionOnly?: boolean } = {}) {
  const cookieStore = await cookies()
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          const temporary = sessionOnly ?? cookieStore.has(SESSION_ONLY_COOKIE)
          list.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, sessionCookieOptions(options, temporary)),
          )
        } catch {
          // Gọi từ Server Component: proxy đã làm mới phiên, bỏ qua.
        }
      },
    },
  })
}
