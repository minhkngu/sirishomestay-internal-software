import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { db } from '@/db/client'
import { readUserId } from '@/lib/supabase/auth-user'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { listEnabledEventTypes, loadAccessContext } from '@/modules/platform'

/** Các loại thông báo Telegram đang bật, để màn hình biết hiện nút nào. Việc chia sẻ bản ghi đi qua menu `⋯`. */
export async function GET() {
  const supabase = await createSupabaseServerClient()
  const userId = await readUserId(supabase)
  const ctx = userId ? await loadAccessContext(db, userId) : null
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const enabledEventTypes = await listEnabledEventTypes(db)
  return NextResponse.json({ enabledEventTypes })
}
