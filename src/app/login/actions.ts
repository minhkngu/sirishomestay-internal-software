'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { db } from '@/db/client'
import { getServerEnv } from '@/lib/env'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { SESSION_ONLY_COOKIE } from '@/lib/supabase/session-cookie'
import { resolveTelegramStartParam } from '@/lib/telegram/deep-link'
import { verifyTelegramInitData } from '@/lib/telegram/init-data'
import type { ActionResult } from '@/lib/action-result'
import { linkTelegramAccount, loadAccessContext } from '@/modules/platform'

const loginInput = z.object({ email: z.string().trim().email(), password: z.string().min(1) })
const BAD = 'Email hoặc mật khẩu không đúng'

async function redirectAfterSignIn(userId: string | undefined, rawInitData: string): Promise<never> {
  const trimmed = rawInitData.trim()
  if (trimmed && userId) {
    const verified = verifyTelegramInitData(trimmed, getServerEnv().telegramBotToken)
    if (verified.ok) {
      const ctx = await loadAccessContext(db, userId)
      if (ctx) {
        const linkResult = await linkTelegramAccount(db, ctx, {
          telegramUserId: verified.user.id,
          telegramUsername: verified.user.username,
        })
        if (linkResult.status !== 'linked') {
          redirect('/?tg_link_error=conflict')
        }
      }
      redirect(resolveTelegramStartParam(verified.startParam))
    }
  }
  redirect('/')
}

export async function login(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = loginInput.safeParse({ email: formData.get('email'), password: formData.get('password') })
  if (!parsed.success) return { ok: false, error: BAD }
  const sessionOnly = formData.get('remember') === '0'
  const supabase = await createSupabaseServerClient({ sessionOnly })
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { ok: false, error: BAD }
  const cookieStore = await cookies()
  if (sessionOnly) cookieStore.set(SESSION_ONLY_COOKIE, '1', { path: '/', httpOnly: true, sameSite: 'lax' })
  else cookieStore.delete(SESSION_ONLY_COOKIE)

  return redirectAfterSignIn(data.user?.id, String(formData.get('telegramInitData') ?? ''))
}

export async function logout(formData?: FormData) {
  const supabase = await createSupabaseServerClient()
  await supabase.auth.signOut()
  ;(await cookies()).delete(SESSION_ONLY_COOKIE)
  const fromTelegram = formData?.get('fromTelegram') === '1'
  redirect(fromTelegram ? '/login?logged_out=1' : '/login')
}
