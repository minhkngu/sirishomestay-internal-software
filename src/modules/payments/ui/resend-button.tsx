'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { formatTimeVN } from '@/domain/dates'
import { resendPaymentRequestAction } from '../actions'

/** Nhắc duyệt qua Telegram; chưa đủ giờ thì nút tắt và ghi lúc gửi lại được. */
export function ResendButton({ id, availableAt, size }: { id: string; availableAt: Date | null; size?: 'sm' }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Button
      variant="outline"
      size={size}
      disabled={pending || !!availableAt}
      onClick={() =>
        start(async () => {
          const result = await resendPaymentRequestAction(id)
          if (!result.ok) return void toast.error(result.error)
          toast.success('Đã gửi duyệt lại')
          router.refresh()
        })
      }
    >
      {availableAt ? `Gửi lại từ ${formatTimeVN(availableAt)}` : 'Gửi duyệt lại'}
    </Button>
  )
}
