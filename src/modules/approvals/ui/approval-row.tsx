'use client'

import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

/** Bấm vào chỗ trống của dòng thì mở popup xem đơn; nút, liên kết và hộp thoại trong dòng giữ việc riêng. */
export function ApprovalRow({
  href,
  recordHref,
  className,
  children,
}: {
  href: string
  /** Link riêng của dòng khi sao chép, chia sẻ; không truyền thì lấy link trong dòng. */
  recordHref?: string
  className?: string
  children: ReactNode
}) {
  const router = useRouter()
  return (
    <TableRow
      className={cn('cursor-pointer', className)}
      data-record-href={recordHref}
      onClick={(e) => {
        const target = e.target as Element
        // Hộp thoại mở từ dòng nằm ngoài cây DOM của dòng nhưng sự kiện React vẫn nổi lên đây.
        if (!e.currentTarget.contains(target) || target.closest('a,button,input,textarea,label')) return
        if (window.getSelection()?.toString()) return
        router.push(href, { scroll: false })
      }}
    >
      {children}
    </TableRow>
  )
}
