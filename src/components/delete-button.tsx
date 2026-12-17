'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DetailDeleteButton, RowDeleteButton } from '@/components/row-actions'

/** Nút Xoá kèm hộp xác nhận: chạy action, báo kết quả rồi làm mới trang. */
export function DeleteButton({
  label,
  title,
  description,
  action,
  onDeleted,
  detail = false,
}: {
  label: string
  title: string
  description?: string
  /** `message`: câu báo khi xong, mặc định "Đã xoá". */
  action: () => Promise<{ ok: true; data?: unknown } | { ok: false; error: string }>
  onDeleted?: () => void
  /** Nút chữ ở đầu trang thay cho biểu tượng trên dòng. */
  detail?: boolean
}) {
  const [confirming, setConfirming] = useState(false)
  const [pending, start] = useTransition()
  const router = useRouter()
  const run = () =>
    start(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      const message = (result.data as { message?: string } | undefined)?.message
      toast.success(message ?? 'Đã xoá')
      if (onDeleted) onDeleted()
      else router.refresh()
    })
  return (
    <>
      {detail ? (
        <DetailDeleteButton disabled={pending} onClick={() => setConfirming(true)} />
      ) : (
        <RowDeleteButton label={label} disabled={pending} onClick={() => setConfirming(true)} />
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={title}
        description={description}
        confirmLabel="Xoá"
        destructive
        onConfirm={run}
      />
    </>
  )
}
