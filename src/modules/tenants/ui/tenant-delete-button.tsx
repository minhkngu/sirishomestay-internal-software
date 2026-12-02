'use client'

import { DetailDeleteButton } from '@/components/row-actions'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { deleteTenantAction } from '../server/tenants/actions'

export function TenantDeleteButton({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  const [ask, setAsk] = useState(false)
  const [pending, start] = useTransition()

  return (
    <>
      <DetailDeleteButton disabled={pending} onClick={() => setAsk(true)} />
      <ConfirmDialog
        open={ask}
        onOpenChange={setAsk}
        title={`Xoá khách ${name}?`}
        destructive
        description="Hồ sơ và giấy tờ của khách sẽ bị xoá vĩnh viễn. Chỉ xoá được khi khách chưa gắn với hợp đồng, cọc hoặc phụ lục."
        confirmLabel="Xoá khách"
        onConfirm={() =>
          start(async () => {
            const r = await deleteTenantAction(id)
            if (!r.ok) {
              toast.error(r.error)
              return
            }
            toast.success('Đã xoá khách')
            router.push('/tenants')
            router.refresh()
          })
        }
      />
    </>
  )
}
