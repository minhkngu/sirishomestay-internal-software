'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { archiveTenantAction } from '../server/tenants/actions'

type ArchiveTarget = { id: string; name: string; archived: boolean }

/**
 * Lưu trữ hoặc khôi phục hồ sơ khách: giữ nguyên hợp đồng, lượt ở và tiền cũ, chỉ ẩn khỏi ô chọn và danh sách mặc định.
 * Dùng chung cho nút ở chi tiết khách và menu ⋯ của từng dòng.
 */
export function useArchiveTenant(): {
  request: (target: ArchiveTarget) => void
  pending: boolean
  dialog: ReactNode
} {
  const router = useRouter()
  const [ask, setAsk] = useState<ArchiveTarget | null>(null)
  const [pending, start] = useTransition()

  function run(target: ArchiveTarget) {
    start(async () => {
      const r = await archiveTenantAction(target.id, !target.archived)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(target.archived ? 'Đã khôi phục hồ sơ' : 'Đã lưu trữ hồ sơ')
      router.refresh()
    })
  }

  return {
    pending,
    // khôi phục không cần hỏi lại; lưu trữ hỏi một lần vì khách biến khỏi danh sách và ô chọn
    request: (target) => (target.archived ? run(target) : setAsk(target)),
    dialog: (
      <ConfirmDialog
        open={ask !== null}
        onOpenChange={(open) => !open && setAsk(null)}
        title={`Lưu trữ khách ${ask?.name ?? ''}?`}
        description="Hồ sơ sẽ ẩn khỏi danh sách và ô chọn khách. Hợp đồng, lượt ở và tiền cũ giữ nguyên; có thể khôi phục bất cứ lúc nào."
        confirmLabel="Lưu trữ"
        onConfirm={() => ask && run(ask)}
      />
    ),
  }
}

/** Nút Lưu trữ / Khôi phục ở trang chi tiết khách. */
export function TenantArchiveButton({ id, name, archived }: { id: string; name: string; archived: boolean }) {
  const { request, pending, dialog } = useArchiveTenant()
  return (
    <>
      <Button variant="outline" disabled={pending} onClick={() => request({ id, name, archived })}>
        {archived ? 'Khôi phục' : 'Lưu trữ'}
      </Button>
      {dialog}
    </>
  )
}
