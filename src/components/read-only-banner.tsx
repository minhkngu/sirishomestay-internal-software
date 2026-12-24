'use client'

import { usePathname } from 'next/navigation'
import { noticeFor, type ReadOnlyNotice } from '@/components/app-shell/read-only'

/** Dải báo "chỉ xem" đầu trang, đặt một chỗ ở khung ứng dụng cho mọi mục. */
export function ReadOnlyBanner({ notices }: { notices: ReadOnlyNotice[] }) {
  const message = noticeFor(notices, usePathname())
  if (!message) return null
  return (
    <p className="mb-4 rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2 text-[13px] text-muted-foreground">
      Chỉ xem: {message}
    </p>
  )
}
