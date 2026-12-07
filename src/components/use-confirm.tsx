'use client'

import { useState, type ReactNode } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'

type Ask = { title: string; description?: string; confirmLabel?: string; onConfirm: () => void }

/**
 * Thay `window.confirm`: gọi `ask({...})` ở chỗ cần xác nhận, đặt `dialog` một lần trong JSX của component.
 * Dùng cho trường hợp xác nhận nằm trong hàm xử lý (menu dòng, nút xoá) và không có sẵn state mở hộp.
 */
export function useConfirm(): { ask: (a: Ask) => void; dialog: ReactNode } {
  const [pending, setPending] = useState<Ask | null>(null)
  const dialog = (
    <ConfirmDialog
      open={!!pending}
      onOpenChange={(o) => !o && setPending(null)}
      title={pending?.title ?? ''}
      description={pending?.description}
      confirmLabel={pending?.confirmLabel ?? 'Xoá'}
      destructive
      onConfirm={() => pending?.onConfirm()}
    />
  )
  return { ask: setPending, dialog }
}
