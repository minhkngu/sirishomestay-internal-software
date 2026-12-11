'use client'

import { useRouter } from 'next/navigation'
import { Suspense, useEffect, type ReactNode } from 'react'
import { FormDialog, type FormDialogSize } from '@/components/form-dialog'
import { RouteModalContext } from '@/components/route-modal-context'
import { useTelegram } from '@/components/telegram/telegram-provider'

function RouteModalSkeleton() {
  return (
    <div className="space-y-3 py-2" aria-busy="true">
      <div className="h-8 w-1/3 rounded-lg bg-muted" />
      <div className="h-24 rounded-xl bg-muted/70" />
      <div className="h-40 rounded-xl bg-muted/70" />
    </div>
  )
}

/** Popup của route chặn (`@modal/(.)<mục>/new`): luôn mở; đóng thì quay về trang trước (giữ nguyên URL và bộ lọc). */
export function RouteModal({
  title,
  description,
  size,
  closeHref,
  children,
}: {
  title: string
  description?: string
  size?: FormDialogSize
  /** Đóng popup bằng cách thay URL (dùng khi mở bằng query, không có trang trước để quay lại). */ closeHref?: string
  children: ReactNode
}) {
  const router = useRouter()
  const { registerModalOpen } = useTelegram()
  useEffect(() => registerModalOpen(), [registerModalOpen])
  return (
    <FormDialog
      open
      title={title}
      description={description}
      size={size}
      onOpenChange={(open) => {
        if (!open) {
          if (closeHref) router.replace(closeHref)
          else router.back()
        }
      }}
    >
      <RouteModalContext.Provider value>
        {/* Thân popup phải chờ ngay trong popup. Nếu để Suspense bên ngoài bắt, popup này bị ẩn nhưng vẫn mở,
            coi mọi cú bấm là bấm ra ngoài và gọi router.back() thêm một lần. */}
        <Suspense fallback={<RouteModalSkeleton />}>{children}</Suspense>
      </RouteModalContext.Provider>
    </FormDialog>
  )
}
