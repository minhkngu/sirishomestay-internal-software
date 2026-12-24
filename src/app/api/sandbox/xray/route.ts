import '@/modules/registrations'

import { NextResponse } from 'next/server'
import { getSandboxContext, xrayKey, xrayStore } from '@/modules/platform'

/** Các lần kiểm quyền gần đây của phiên xem thử đang mở. Chỉ quản trị viên đang xem thử đọc được. */
export async function GET() {
  const ctx = await getSandboxContext()
  if (!ctx?.sandbox) return new NextResponse(null, { status: 404 })
  return NextResponse.json(xrayStore.list(xrayKey(ctx.sandbox.realUserId, ctx.userId)), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
