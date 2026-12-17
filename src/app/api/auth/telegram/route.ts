import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { db } from '@/db/client'
import { getServerEnv } from '@/lib/env'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { readUserId } from '@/lib/supabase/auth-user'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { SESSION_ONLY_COOKIE } from '@/lib/supabase/session-cookie'
import { resolveTelegramStartParam } from '@/lib/telegram/deep-link'
import { verifyTelegramInitData } from '@/lib/telegram/init-data'
import { findUserByTelegramId, linkTelegramAccount, loadAccessContext, syncTelegramUsername } from '@/modules/platform'

export async function POST(req: Request) {
  let rawInitData = ''
  try {
    const body = (await req.json()) as { initData?: unknown }
    if (typeof body?.initData === 'string') rawInitData = body.initData
  } catch {
    return NextResponse.json({ status: 'invalid', error: 'Yêu cầu không hợp lệ' }, { status: 400 })
  }

  const env = getServerEnv()
  const verified = verifyTelegramInitData(rawInitData, env.telegramBotToken)
  if (!verified.ok) {
    const status = verified.reason === 'missing_token' ? 500 : 401
    return NextResponse.json({ status: 'invalid', error: 'Không xác thực được phiên Telegram' }, { status })
  }

  const profile = await findUserByTelegramId(db, verified.user.id)
  if (!profile) {
    // Nếu nhân viên đã đăng nhập sẵn bằng cookie trước khi gắn Telegram, tự liên kết luôn cho phiên hiện tại.
    const supabase = await createSupabaseServerClient()
    const currentUserId = await readUserId(supabase)
    if (currentUserId) {
      const ctx = await loadAccessContext(db, currentUserId)
      if (ctx) {
        const linked = await linkTelegramAccount(db, ctx, {
          telegramUserId: verified.user.id,
          telegramUsername: verified.user.username,
        })
        if (linked.status === 'linked') {
          return NextResponse.json({
            status: 'authenticated',
            redirectTo: resolveTelegramStartParam(verified.startParam),
          })
        }
      }
    }
    return NextResponse.json({
      status: 'unlinked',
      telegramUser: {
        id: verified.user.id,
        username: verified.user.username,
        firstName: verified.user.firstName,
      },
    })
  }

  if (!profile.isActive) {
    return NextResponse.json({ status: 'disabled', error: 'Tài khoản đã bị khoá' }, { status: 403 })
  }

  if (!env.supabaseServiceRoleKey) {
    return NextResponse.json({ status: 'error', error: 'Thiếu cấu hình xác thực máy chủ' }, { status: 500 })
  }

  if (profile.telegramUsername !== verified.user.username) {
    await syncTelegramUsername(db, profile.id, verified.user.username)
  }

  const { data: linkData, error: linkError } = await supabaseAdmin().auth.admin.generateLink({
    type: 'magiclink',
    email: profile.email,
  })
  const tokenHash = linkData?.properties?.hashed_token
  if (linkError || !tokenHash) {
    return NextResponse.json({ status: 'error', error: 'Không tạo được phiên đăng nhập' }, { status: 500 })
  }

  // Đăng nhập qua Telegram luôn ghi nhớ.
  const supabase = await createSupabaseServerClient({ sessionOnly: false })
  const { error: otpError } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'magiclink',
  })
  if (otpError) {
    return NextResponse.json({ status: 'error', error: 'Không xác nhận được phiên đăng nhập' }, { status: 500 })
  }

  const response = NextResponse.json({
    status: 'authenticated',
    redirectTo: resolveTelegramStartParam(verified.startParam),
  })
  response.cookies.delete(SESSION_ONLY_COOKIE)
  return response
}
