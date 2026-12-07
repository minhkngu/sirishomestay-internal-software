'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { db } from '@/db/client'
import { getServerEnv, publicEnv } from '@/lib/env'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { resolveTelegramStartParam } from '@/lib/telegram/deep-link'
import { verifyTelegramInitData } from '@/lib/telegram/init-data'
import type { ActionResult } from '@/lib/action-result'
import { linkTelegramAccount, loadAccessContext } from '@/modules/platform'
import { listDemoAccounts } from '@/modules/users'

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
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { ok: false, error: BAD }

  return redirectAfterSignIn(data.user?.id, String(formData.get('telegramInitData') ?? ''))
}

/** Đăng nhập nhanh bằng tài khoản mẫu — chỉ khi bật demo mode và đúng là tài khoản is_demo. */
export async function demoLogin(email: string, telegramInitData?: string): Promise<ActionResult> {
  const demoPassword = getServerEnv().demoPassword
  if (!publicEnv.demoMode || !demoPassword) return { ok: false, error: 'Không bật chế độ thử' }
  // Chốt chặn: dù lỡ bật demo mode, bản production không bao giờ cho đăng nhập nhanh.
  if (process.env.VERCEL_ENV === 'production') return { ok: false, error: 'Không bật chế độ thử' }
  const account = (await listDemoAccounts(db)).find((a) => a.email === email)
  if (!account) return { ok: false, error: 'Không có tài khoản mẫu này' }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: demoPassword })
  if (error) {
    console.error(`[demoLogin] ${email}: ${error.message}`)
    return {
      ok: false,
      error: 'Tài khoản mẫu chưa đặt mật khẩu thử hoặc sai email đăng nhập. Chạy lại npm run db:seed.',
    }
  }

  return redirectAfterSignIn(data.user?.id, telegramInitData ?? '')
}

export async function logout(formData?: FormData) {
  const supabase = await createSupabaseServerClient()
  await supabase.auth.signOut()
  const fromTelegram = formData?.get('fromTelegram') === '1'
  redirect(fromTelegram ? '/login?logged_out=1' : '/login')
}
