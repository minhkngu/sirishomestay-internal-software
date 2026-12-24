import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { getServerEnv } from '@/lib/env'
import { bearerMatches, runScheduledTelegramRules } from '../../_lib/run-scheduled-telegram-rules'

/**
 * Điểm gọi công khai cho pg_cron của Supabase (mỗi 30 phút): gửi các tin Telegram hẹn giờ đã đến giờ.
 * Bắt buộc `Authorization: Bearer <CRON_SECRET>`; thiếu cấu hình thì từ chối (503), sai mã thì 401.
 */
export async function POST(req: Request) {
  const { cronSecret } = getServerEnv()
  if (!cronSecret) return NextResponse.json({ ok: false, error: 'Chưa cấu hình CRON_SECRET' }, { status: 503 })
  if (!bearerMatches(req.headers.get('authorization'), cronSecret)) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  await runScheduledTelegramRules()
  return NextResponse.json({ ok: true })
}
