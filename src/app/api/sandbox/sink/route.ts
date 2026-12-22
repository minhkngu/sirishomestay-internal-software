import '@/modules/registrations'
import { NextResponse } from 'next/server'
import { db } from '@/db/client'
import { readUserId } from '@/lib/supabase/auth-user'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { loadAccessContext } from '@/modules/platform'

/** Nhận và bỏ đi tệp "tải lên" khi quản trị viên đang xem thử (kho lưu trữ thật không bị ghi). Chỉ quản trị viên được gọi. */
export async function PUT(req: Request) {
  const userId = await readUserId(await createSupabaseServerClient())
  const ctx = userId ? await loadAccessContext(db, userId) : null
  if (!ctx?.isAdmin) return new NextResponse('Forbidden', { status: 403 })
  await req.body?.cancel()
  return new NextResponse(null, { status: 204 })
}
