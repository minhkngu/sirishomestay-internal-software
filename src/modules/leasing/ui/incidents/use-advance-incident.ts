'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { setIncidentStatusAction } from '../../server/incidents/actions'

/** Nhãn nút hoàn tất sự cố. `busy` là lúc đang lưu. */
export function advanceLabel(busy = false): string {
  return busy ? 'Đang lưu…' : 'Hoàn tất'
}

/**
 * Hoàn tất sự cố từ danh sách, bảng hoặc popup.
 * `busyId` là sự cố đang được lưu, để nút của đúng dòng đó báo đang làm.
 */
export function useAdvanceIncident(onDone?: (detail: unknown) => void, withDetail = false) {
  const [pending, start] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)

  function advance(id: string) {
    setBusyId(id)
    start(async () => {
      try {
        // Server action đã revalidatePath nên danh sách tự cập nhật, không cần router.refresh().
        const r = await setIncidentStatusAction(id, 'done', withDetail)
        if (!r.ok) return void toast.error(r.error)
        onDone?.(r.data.detail)
      } finally {
        setBusyId(null)
      }
    })
  }

  return { advance, pending, busyId }
}
