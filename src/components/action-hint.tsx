'use client'

import Link from 'next/link'
import { QuestionIcon as CircleHelp } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** Nút "?" bấm (chạm) để đọc vì sao một thao tác đang bị khoá; không hiện gì khi không có lý do. */
export function ActionHint({
  reason,
  link,
}: {
  reason: string | null | undefined
  /** Hồ sơ đang chặn thao tác, nếu mở được. */
  link?: { href: string; label: string }
}) {
  if (!reason) return null
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" size="icon-sm" variant="ghost" aria-label="Vì sao bị khoá" />}>
        <CircleHelp className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-64 text-[13px]">
        <p>{reason}</p>
        {link && (
          <Link
            prefetch={false}
            href={link.href}
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            {link.label}
          </Link>
        )}
      </PopoverContent>
    </Popover>
  )
}
