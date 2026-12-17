'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { RowActions, RowDeleteButton, RowEditLink } from '@/components/row-actions'
import { deleteHandoverAction } from '../../server/handovers/actions'

/** Sửa (mở biên bản) và xoá biên bản bàn giao ngay trên dòng ở hợp đồng. */
export function HandoverRowActions({ id, title, canDelete }: { id: string; title: string; canDelete: boolean }) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  return (
    <>
      <RowActions>
        <RowEditLink label={`Sửa ${title}`} href={`/handovers/${id}`} />
        {canDelete && <RowDeleteButton label={`Xoá ${title}`} onClick={() => setAsking(true)} />}
      </RowActions>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Xoá ${title.toLowerCase()}?`}
        description="Biên bản cùng ảnh và bản PDF đã lưu bị xoá. Không hoàn tác được."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          const r = await deleteHandoverAction(id)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá biên bản')
          setAsking(false)
          router.refresh()
        }}
      />
    </>
  )
}
